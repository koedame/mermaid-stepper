/*
 * Reads a packet diagram. In Mermaid 11.16 to 12.4, one <g> per row of bits holds, for each block
 * in the row, in the order written: rect.packetBlock, text.packetLabel, then (unless `showBits:
 * false`) text.packetByte.start and, for a block of more than one bit, text.packetByte.end.
 *
 * A field that does not fit in what is left of its row is drawn as one block per row it is in,
 * each with the field's label. So the blocks are put together into fields by the bits the source
 * gives each field (Mermaid's rules: `a-b`, `a`, or `+n` after the last bit) and the bit numbers
 * drawn over each block. Mermaid 12 can number the bits of a row right to left (`bitOrder:
 * descending`); the blocks keep the order written, and the numbers change ends. Without bit
 * numbers, the bits of a row are those with which the fields, split as Mermaid splits them, give
 * the rows drawn. When the source's fields are not those drawn, the diagram is not read.
 *
 * `#n` counts the fields in the order written. Items cannot be used.
 */

import { boxer, drawnText, keyOf, ownElements, partsMap, unasked, union, type DiagramMap, type Part, type Why } from './common.js';
import { sourceLines } from './drawn.js';

export interface Field {
  start: number;
  end: number;
}

/** The fields a packet's source writes, with their bits as Mermaid works them out, or `null` when a line cannot be read. */
export function packetWritten(source: string, why: Why = unasked): Field[] | null {
  const body = sourceLines(source, /^packet(?:-beta)?(?![\w-])/, { inline: true });
  if (!body) return null;
  const out: Field[] = [];
  let last = -1;
  let description = false;
  for (const { text, line } of body) {
    const t = text.trim();
    if (description) {
      description = !t.includes('}');
      continue;
    }
    if (t === '' || /^(title|accTitle)\b/.test(t) || (/^accDescr\b/.test(t) && !/^accDescr\s*\{/.test(t))) continue;
    if (/^accDescr\s*\{/.test(t)) {
      description = !t.includes('}');
      continue;
    }
    const m = /^(?:(\d+)(?:\s*-\s*(\d+))?|\+\s*(\d+))\s*:(.*)$/.exec(t);
    if (!m || !/^\s*["']/.test(m[4] as string)) return why(`line ${line} of the source is not read as a field (its bits, as "0-15", "16" or "+8", then ":" and its name in quotes)`);
    const start = m[3] !== undefined ? last + 1 : Number(m[1]);
    const end = m[3] !== undefined ? start + Number(m[3]) - 1 : m[2] !== undefined ? Number(m[2]) : start;
    last = end;
    out.push({ start, end });
  }
  return out;
}

/** How many blocks of fields are tried, at most, when the bits of a row are worked out from the rows drawn. */
export const SPLIT_BUDGET = 200_000;

/**
 * The blocks of each field when Mermaid puts the fields into rows of `perRow` bits, if that gives
 * the rows drawn (how many blocks each holds); `null` at the first row that differs, or past
 * `budget` blocks. `work` counts the blocks made.
 */
function split(list: Field[], perRow: number, drawn: number[], budget: number): { groups: number[][] | null; work: number } {
  const groups: number[][] = [];
  let row = 0;
  let inRow = 0;
  let n = 0;
  for (const f of list) {
    const mine: number[] = [];
    for (let start = f.start; start <= f.end;) {
      if (n >= budget || row >= drawn.length) return { groups: null, work: n };
      const rowEnd = (Math.floor(start / perRow) + 1) * perRow - 1;
      const end = Math.min(f.end, rowEnd);
      mine.push(n++);
      inRow++;
      if (end === rowEnd) {
        if (inRow !== drawn[row]) return { groups: null, work: n };
        row++;
        inRow = 0;
      }
      start = end + 1;
    }
    groups.push(mine);
  }
  if (inRow > 0 && inRow === drawn[row]) row++;
  else if (inRow > 0) return { groups: null, work: n };
  return { groups: row === drawn.length ? groups : null, work: n };
}

/**
 * The blocks of each field, with the bits of a row worked out from the rows drawn (how many blocks
 * each holds). The fields cover the bits from 0 on with no gap (Mermaid draws no other), so with
 * `m` rows, a row holds `perRow` bits where `m` rows are what `perRow` makes of all the bits, and
 * the first row ends in the field its last block is of: only the values these leave are tried, each
 * up to the first row that differs, and within a budget of blocks; `null` when none gives the rows.
 * `work` counts the blocks made.
 */
export function byRows(list: Field[], drawn: number[]): { groups: number[][] | null; work: number } {
  const bits = (list[list.length - 1]?.end ?? -1) + 1;
  const m = drawn.length;
  if (bits <= 0 || m === 0) return { groups: null, work: 0 };
  let lo = bits;
  let hi = bits;
  if (m > 1) {
    const ends = list[(drawn[0] as number) - 1];
    if (!ends) return { groups: null, work: 0 };
    lo = Math.max(Math.ceil(bits / m), ends.start + 1);
    hi = Math.min(Math.floor((bits - 1) / (m - 1)), ends.end + 1);
  }
  let work = 0;
  for (let perRow = lo; perRow <= hi && work < SPLIT_BUDGET; perRow++) {
    const s = split(list, perRow, drawn, SPLIT_BUDGET - work);
    work += Math.max(1, s.work);
    if (s.groups) return { groups: s.groups, work };
  }
  return { groups: null, work };
}

interface Block {
  rect: SVGRectElement;
  texts: SVGTextElement[];
  label: SVGTextElement | null;
  /** Its first and last bit, from the numbers drawn over it; `null` without them. */
  bits: [number, number] | null;
  /** Whether it starts its row. */
  first: boolean;
}

export function readPacket(svg: SVGSVGElement, written: Field[] | null, why: Why = unasked): DiagramMap | null {
  // A row's first block is the first one met in its <g>.
  const rowsSeen = new Set<Element | null>();
  const blocks: Block[] = ownElements<SVGRectElement>(svg, 'rect.packetBlock').map((rect) => {
    // A block's label and bit numbers are the texts after its rect, up to the next rect.
    const texts: SVGTextElement[] = [];
    for (let el = rect.nextElementSibling; el && !el.matches('rect.packetBlock'); el = el.nextElementSibling) {
      if (el instanceof SVGTextElement) texts.push(el);
    }
    const numbers = texts.filter((t) => t.matches('.packetByte')).map((t) => Number(drawnText(t))).filter((n) => Number.isInteger(n));
    const first = !rowsSeen.has(rect.parentElement);
    rowsSeen.add(rect.parentElement);
    return { rect, texts, label: texts.find((t) => t.matches('.packetLabel')) ?? null, bits: numbers.length > 0 ? [Math.min(...numbers), Math.max(...numbers)] : null, first };
  });
  if (blocks.length === 0) return null;
  const list = written;
  if (!list) return null;

  let groups: number[][] | null = null;
  if (blocks.every((b) => b.bits !== null)) {
    // By the bits drawn over each block.
    groups = [];
    let k = 0;
    for (const f of list) {
      const mine: number[] = [];
      for (; k < blocks.length; k++) {
        const [lo, hi] = (blocks[k] as Block).bits as [number, number];
        if (lo < f.start || hi > f.end) break;
        mine.push(k);
      }
      if (mine.length === 0) return why(`no block is drawn with the bits ${f.start} to ${f.end} of field #${groups.length + 1} of the source`);
      groups.push(mine);
    }
    if (k !== blocks.length) return why(`Mermaid drew ${blocks.length - k} more ${blocks.length - k === 1 ? 'block' : 'blocks'} than the fields of the source take`);
  } else {
    // Without bit numbers: the bits of a row with which the fields give the rows drawn.
    const rows: number[] = [];
    for (const b of blocks) {
      if (b.first || rows.length === 0) rows.push(0);
      rows[rows.length - 1] = (rows[rows.length - 1] as number) + 1;
    }
    groups = byRows(list, rows).groups;
    if (!groups) return why('the fields of the source do not give the rows of blocks Mermaid drew, whatever the bits of a row');
  }

  const box = boxer(svg);
  const parts: Part[] = groups.map((group, n) => {
    const mine = group.map((i) => blocks[i] as Block);
    const first = mine[0] as Block;
    return {
      key: keyOf('field', n + 1), role: 'field', id: null, text: drawnText(first.label) || null, number: n + 1, place: false,
      element: first.rect, box: union(mine.map((b) => box(b.rect))), outline: mine.map((b) => b.rect),
      with: mine.flatMap((b) => [b.rect, ...b.texts]), within: [],
    };
  });
  return partsMap(parts);
}

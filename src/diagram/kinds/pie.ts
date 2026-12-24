/*
 * Reads a pie chart. Mermaid 13 gives a slice, its percentage and its legend row the same
 * data-id ("slice:<label>"), which matches them without their colours. In Mermaid 11.16 to 12.4:
 *
 *   <g>        circle.pieOuterCircle, then one path.pieCircle (a wedge) per slice, then one
 *              text.slice (its percentage) per slice, in the same order
 *   g.legend   one per section: a rect filled with the slice's colour, and a text with the label
 *              ("label [value]" with showData)
 *
 * Mermaid keeps the sections in the order the source first writes each label (a label written
 * again is dropped), draws a legend row for each, and a slice only for those of at least 1% of
 * the sum (none for 0). Slices are not sorted by value. So the slices are matched to the legend
 * rows by the sections the source writes, and the colour of each slice (that of its row) must
 * agree; without the source, each slice takes the next row of its colour.
 *
 * `#n` counts the sections ("slices") in the order written. A section drawn with no slice is its
 * legend row only. Items cannot be used.
 */

import { boxer, drawnText, keyOf, ownElements, partsMap, type DiagramMap, type Part } from './common.js';
import { sourceLines } from './drawn.js';

/** What a pie's source writes: its sections, and whether it shows their values. */
export interface PieWritten {
  list: { label: string; value: number }[];
  showData: boolean;
}

/** The sections a pie's source writes, in Mermaid's order (the first of each label), and whether it shows the values; `null` when it is not a pie chart. */
export function pieWritten(source: string): PieWritten | null {
  const body = sourceLines(source, /^pie\b/, { descriptions: true });
  if (!body) return null;
  const seen = new Map<string, number>();
  for (const { text } of body) {
    const t = text.trim();
    const m = /^"((?:[^"\\]|\\.)*)"\s*:\s*([-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?)$/i.exec(t);
    if (!m) continue;
    const label = (m[1] as string).replace(/\\(.)/g, '$1');
    if (!seen.has(label)) seen.set(label, Number(m[2]));
  }
  return { list: [...seen].map(([label, value]) => ({ label, value })), showData: sourceLines(source, /^pie\s+showData\b/) !== null };
}

/** A colour as the browser writes it, so that one written as #hex, hsl() or rgb() compares with the others. */
function colour(c: string | null): string {
  if (!c) return '';
  const s = document.createElement('i').style;
  s.color = c;
  return s.color;
}

/**
 * A label without the value showData puts after it: from the first " [" after which the text has no
 * "]" but the last, which ends it (as / \[[^\]]*\]$/ finds it, without the time that pattern takes
 * on a label of many " [").
 */
export function withoutValue(shown: string): string {
  if (!shown.endsWith(']')) return shown;
  const at = shown.indexOf(' [', shown.lastIndexOf(']', shown.length - 2) + 1);
  return at < 0 ? shown : shown.slice(0, at);
}

export function readPie(svg: SVGSVGElement, written: PieWritten | null): DiagramMap | null {
  const slices = ownElements<SVGPathElement>(svg, 'path.pieCircle');
  const percents = ownElements<SVGTextElement>(svg, 'text.slice');
  const rows = ownElements<SVGGElement>(svg, 'g.legend');
  if (rows.length === 0 || percents.length !== slices.length) return null;
  const rowColour = rows.map((r) => colour(r.querySelector<SVGRectElement>(':scope > rect')?.style.fill ?? null));
  const sliceColour = slices.map((s) => colour(s.getAttribute('fill')));

  // The slice of each row, or -1.
  let sliceOf: number[] | null = null;
  const read = written;
  const list = read?.list ?? null;
  const named = slices.every((s) => s.hasAttribute('data-id')) && rows.every((r) => r.hasAttribute('data-id'));
  if (named) sliceOf = rows.map((r) => slices.findIndex((s) => s.getAttribute('data-id') === r.getAttribute('data-id')));
  if (!sliceOf && list && list.length === rows.length) {
    const sum = list.reduce((a, s) => a + s.value, 0);
    const drawn = list.map((s) => sum > 0 && (s.value / sum) * 100 >= 1);
    if (drawn.filter(Boolean).length === slices.length) {
      let k = 0;
      sliceOf = drawn.map((d) => (d ? k++ : -1));
      if (!sliceOf.every((s, row) => s < 0 || sliceColour[s] === rowColour[row])) sliceOf = null;
    }
  }
  if (!sliceOf) {
    // In order, each slice is the next row of its colour (the colours repeat after twelve rows).
    sliceOf = rows.map(() => -1);
    let row = 0;
    for (let s = 0; s < slices.length; s++) {
      while (row < rows.length && rowColour[row] !== sliceColour[s]) row++;
      if (row >= rows.length) return null;
      sliceOf[row++] = s;
    }
  }

  const box = boxer(svg);
  const parts: Part[] = rows.map((row, i) => {
    const s = sliceOf[i] as number;
    const slice = s >= 0 ? (slices[s] as SVGPathElement) : null;
    const mark = row.querySelector<SVGRectElement>(':scope > rect');
    // With showData the value follows the label, in brackets; only the label is the slice's name.
    const shown = drawnText(row.querySelector('text'));
    const text = read?.showData ? withoutValue(shown) : shown;
    return {
      key: keyOf('slice', i + 1), role: 'slice', id: null, text: text || null, number: i + 1, place: false,
      // A section with no slice is its legend row; the mark of the row stands for it (not the row: it
      // holds the label, and a part that holds its label is taken for a place with that fill).
      element: slice ?? mark ?? row, box: box(slice ?? row), outline: [...(slice ? [slice] : []), ...(mark ? [mark] : [])],
      with: [...(slice ? [slice, percents[s] as SVGTextElement] : []), row], within: [],
    };
  });
  return partsMap(parts);
}

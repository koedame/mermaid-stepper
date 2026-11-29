/*
 * Reads an XY chart. In Mermaid 11.16 to 12.4:
 *
 *   g.main > g.plot
 *     g.bar-plot-<k>    one rect per value, then (showDataLabel) one text per bar that has a size
 *     g.line-plot-<k>   one path through the values ("M x,y L x,y …"), then g.labels > text for the
 *                       values written with a label; k is the series' place in the source, bars
 *                       and lines counted together
 *   g.main > g.bottom-axis, g.left-axis, g.top-axis, g.right-axis
 *                     g.label > text per category or number, g.ticks > path per tick mark
 *   g.main > g.legend (from 11.17) the titles of the series
 *
 * The categories (x-axis [a, b, c]) are on the bottom axis, or on the left one when the chart is
 * horizontal: the axis whose labels are as many as the values, each where its values are.
 *
 * `#n` counts the columns: the n-th value of every series, the category it is drawn at. A column
 * is named by the category's text as drawn (Mermaid drops the spaces of a category written
 * without quotes). A line is one path, so a column hides its bars and labels, and its point of a
 * line stays. Items cannot be used.
 */

import { boxer, centre, drawnText, keyOf, ownElements, partsMap, rootTransform, union, type Box, type DiagramMap, type Part, type Point } from './common.js';
import { sourceLines } from './drawn.js';

/** The vertices of a path of straight lines ("M x,y L x,y …"), in its own coordinates, or `null` for another shape. */
function vertices(d: string): Point[] | null {
  const t = d.trim();
  if (!/^M/i.test(t) || /[CcQqSsTtAaHhVvZz]/.test(t)) return null;
  const out: Point[] = [];
  for (const m of t.matchAll(/[ML]\s*(-?[\d.]+(?:e[-+]?\d+)?)\s*[, ]\s*(-?[\d.]+(?:e[-+]?\d+)?)/gi)) out.push([Number(m[1]), Number(m[2])]);
  return out.length > 0 ? out : null;
}

interface Series {
  index: number;
  bars: SVGRectElement[];
  /** The text over each bar (showDataLabel), by bar. */
  barTexts: (SVGTextElement | null)[];
  path: SVGPathElement | null;
  /** The vertices of a line, in the coordinates of the outer svg. */
  at: Point[];
  /** The label of each vertex, by vertex. */
  pointTexts: (SVGTextElement | null)[];
}

/** What an XY chart's source writes that its reader needs: whether the chart is horizontal. */
export interface XyWritten {
  horizontal: boolean;
}

/** Whether an XY chart's source makes it horizontal, or `null` when it is not an XY chart. */
export function xychartWritten(source: string): XyWritten | null {
  if (sourceLines(source, /^xychart(?:-beta)?\b/) === null) return null;
  return { horizontal: sourceLines(source, /^xychart(?:-beta)?\s+horizontal\b/) !== null };
}

export function readXychart(svg: SVGSVGElement, written: XyWritten | null): DiagramMap | null {
  const plot = ownElements<SVGGElement>(svg, 'g.main > g.plot')[0];
  if (!plot) return null;
  const box = boxer(svg);
  const toRoot = rootTransform(svg);
  const series: Series[] = [];
  for (const g of Array.from(plot.children)) {
    const m = /(?:^|\s)(bar|line)-plot-(\d+)(?:\s|$)/.exec(g.getAttribute('class') ?? '');
    if (!m || !(g instanceof SVGGElement)) continue;
    const s: Series = { index: Number(m[2]), bars: [], barTexts: [], path: null, at: [], pointTexts: [] };
    if (m[1] === 'bar') {
      s.bars = Array.from(g.children).filter((c): c is SVGRectElement => c instanceof SVGRectElement);
      // Mermaid writes a text only over the bars that have a size, in order.
      const texts = Array.from(g.children).filter((c): c is SVGTextElement => c instanceof SVGTextElement);
      let k = 0;
      s.barTexts = s.bars.map((r) => (Number(r.getAttribute('width')) > 0 && Number(r.getAttribute('height')) > 0 ? texts[k++] ?? null : null));
    } else {
      s.path = Array.from(g.children).find((c): c is SVGPathElement => c instanceof SVGPathElement) ?? null;
      const v = s.path ? vertices(s.path.getAttribute('d') ?? '') : null;
      if (!s.path || !v) return null;
      const map = toRoot(s.path);
      s.at = v.map(([x, y]) => map(x, y));
      s.pointTexts = s.at.map(() => null);
      // A label is drawn only for the values written with one: each goes with the vertex nearest it.
      for (const t of Array.from(g.querySelectorAll<SVGTextElement>(':scope > g.labels > text'))) {
        const c = centre(box(t));
        let best = -1;
        let bestD = Infinity;
        s.at.forEach((p, i) => {
          const d = Math.hypot(p[0] - c[0], p[1] - c[1]);
          if (d < bestD && s.pointTexts[i] === null) {
            bestD = d;
            best = i;
          }
        });
        if (best >= 0) s.pointTexts[best] = t;
      }
    }
    series.push(s);
  }
  if (series.length === 0) return null;
  series.sort((a, b) => a.index - b.index);

  // Along which axis the values go: across (x) unless the source says the chart is horizontal,
  // or, without it, bars of one series stand at the same x.
  const horizontal = written ? written.horizontal : series.some((s) => s.bars.length > 1 && s.bars.every((r) => r.getAttribute('x') === s.bars[0]?.getAttribute('x')));
  const along = (p: Point) => (horizontal ? p[1] : p[0]);
  const count = Math.max(...series.map((s) => Math.max(s.bars.length, s.at.length)));
  const barBox = new Map<SVGRectElement, Box>();
  for (const s of series) for (const r of s.bars) barBox.set(r, box(r));
  const valueAt = (i: number): number | null => {
    for (const s of series) {
      const r = s.bars[i];
      if (r) return along(centre(barBox.get(r) as Box));
      const p = s.at[i];
      if (p) return along(p);
    }
    return null;
  };

  // The axis of the categories: as many labels as values, each where its values are.
  let labels: SVGTextElement[] = [];
  let ticks: SVGPathElement[] = [];
  for (const side of horizontal ? ['left', 'right'] : ['bottom', 'top']) {
    const g = ownElements<SVGGElement>(svg, `g.main > g.${side}-axis`)[0];
    const texts = g ? Array.from(g.querySelectorAll<SVGTextElement>(':scope > g.label > text')) : [];
    if (texts.length !== count) continue;
    const fits = texts.every((t, i) => {
      const v = valueAt(i);
      return v !== null && Math.abs(along(centre(box(t))) - v) < 2;
    });
    if (!fits) continue;
    labels = texts;
    ticks = Array.from(g?.querySelectorAll<SVGPathElement>(':scope > g.ticks > path') ?? []);
    break;
  }

  const parts: Part[] = [];
  for (let i = 0; i < count; i++) {
    const label = labels[i] ?? null;
    const bars: SVGRectElement[] = [];
    const texts: SVGTextElement[] = [];
    const boxes: Box[] = [];
    for (const s of series) {
      const r = s.bars[i];
      if (r) {
        bars.push(r);
        boxes.push(barBox.get(r) as Box);
        const t = s.barTexts[i];
        if (t) texts.push(t);
      }
      const p = s.at[i];
      if (p) {
        boxes.push({ x0: p[0] - 3, y0: p[1] - 3, x1: p[0] + 3, y1: p[1] + 3 });
        const t = s.pointTexts[i];
        if (t) texts.push(t);
      }
    }
    if (label) boxes.push(box(label));
    const tick = ticks[i];
    const element = bars[0] ?? label ?? (series[0]?.path as SVGGraphicsElement);
    parts.push({
      key: keyOf('column', i + 1), role: 'column', id: null, text: label ? drawnText(label) || null : null, number: i + 1, place: false,
      element, box: union(boxes),
      // A column of bars is outlined by its bars; one of points only, by a box around them and its category.
      outline: bars.length > 0 ? bars : [label ?? plot],
      with: [...bars, ...texts, ...(label ? [label] : []), ...(tick ? [tick] : [])], within: [],
    });
  }
  return partsMap(parts);
}

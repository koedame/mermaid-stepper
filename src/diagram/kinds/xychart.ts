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
 * horizontal: there they are taken when they are as many as the values, each where its values are.
 * Which way the chart goes is read from the axes Mermaid drew (the source's first line says so,
 * and so can the configuration, which the reader does not see): a vertical chart has a bottom axis
 * (the categories) and a left one (the numbers), a horizontal chart a left axis (the categories)
 * and a top one (the numbers). The numbers are never taken for categories, however they lie.
 *
 * `#n` counts the columns: the n-th value of every series, the category it is drawn at. A column
 * is named by the category's text as drawn (Mermaid drops the spaces of a category written
 * without quotes). A line is one path, so a column hides its bars and labels, and its point of a
 * line stays. Items cannot be used.
 */

import { boxer, centre, drawnText, keyOf, ownElements, partsMap, rootTransform, union, type Box, type DiagramMap, type Part, type Point } from './common.js';

/**
 * The vertices of a path of straight lines ("M x,y L x,y …"; a line of one value is "M x,y Z"), in
 * its own coordinates, or `null` for another shape.
 */
function vertices(d: string): Point[] | null {
  const t = d.trim().replace(/\s*Z$/i, '');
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
  /** The labels of a line, in the order drawn. */
  labels: SVGTextElement[];
}

export function readXychart(svg: SVGSVGElement): DiagramMap | null {
  const plot = ownElements<SVGGElement>(svg, 'g.main > g.plot')[0];
  if (!plot) return null;
  const box = boxer(svg);
  const toRoot = rootTransform(svg);
  const series: Series[] = [];
  for (const g of Array.from(plot.children)) {
    const m = /(?:^|\s)(bar|line)-plot-(\d+)(?:\s|$)/.exec(g.getAttribute('class') ?? '');
    if (!m || !(g instanceof SVGGElement)) continue;
    const s: Series = { index: Number(m[2]), bars: [], barTexts: [], path: null, at: [], pointTexts: [], labels: [] };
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
      s.labels = Array.from(g.querySelectorAll<SVGTextElement>(':scope > g.labels > text'));
    }
    series.push(s);
  }
  if (series.length === 0) return null;
  series.sort((a, b) => a.index - b.index);

  const count = Math.max(...series.map((s) => Math.max(s.bars.length, s.at.length)));
  const barBox = new Map<SVGRectElement, Box>();
  for (const s of series) for (const r of s.bars) barBox.set(r, box(r));
  /** A bar Mermaid drew with a size: one for a value the series does not have (fewer values than categories) has none. */
  const sizedBar = (r: SVGRectElement | undefined): r is SVGRectElement => {
    const b = r ? barBox.get(r) : undefined;
    return !!b && b.x1 - b.x0 > 0 && b.y1 - b.y0 > 0;
  };

  // Which way the chart goes, from the axes drawn: the numbers are along the left of a vertical
  // chart and along the top of a horizontal one, and the categories along the bottom or the left.
  const axis = (side: string) => ownElements<SVGGElement>(svg, `g.main > g.${side}-axis`)[0] ?? null;
  const bottom = axis('bottom');
  const top = axis('top');
  // Mermaid draws two axes: the bottom and the left one, or the left and the top one. With neither
  // a bottom nor a top one, there are no categories to take, whichever way the chart goes.
  const horizontal = top !== null && bottom === null;
  const along = (p: Point) => (horizontal ? p[1] : p[0]);
  // A label is drawn only for the values written with one, in their order, over its vertex along
  // the axis of the categories: each goes with the vertex after the last one taken that is nearest
  // it along that axis (the vertices go one way along it, so the walk stops where they get further).
  for (const s of series) {
    let next = 0;
    for (const t of s.labels) {
      if (next >= s.at.length) break;
      const c = along(centre(box(t)));
      const off = (i: number) => Math.abs(along(s.at[i] as Point) - c);
      let i = next;
      while (i + 1 < s.at.length && off(i + 1) < off(i)) i++;
      s.pointTexts[i] = t;
      next = i + 1;
    }
  }
  const valueAt = (i: number): number | null => {
    for (const s of series) {
      const r = s.bars[i];
      if (sizedBar(r)) return along(centre(barBox.get(r) as Box));
      const p = s.at[i];
      if (p) return along(p);
    }
    return null;
  };
  // The categories: the labels of their axis, when they are as many as the values, each where its
  // values are (an axis of numbers in their place, `x-axis 0 --> 10`, names no column).
  const named = horizontal ? axis('left') : bottom;
  const texts = named ? Array.from(named.querySelectorAll<SVGTextElement>(':scope > g.label > text')) : [];
  const fits = texts.length === count && texts.every((t, i) => {
    const v = valueAt(i);
    return v !== null && Math.abs(along(centre(box(t))) - v) < 2;
  });
  const labels = fits ? texts : [];
  const ticks = fits ? Array.from(named?.querySelectorAll<SVGPathElement>(':scope > g.ticks > path') ?? []) : [];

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
    // A bar with no size outlines nothing: the column is then outlined as one of points is.
    const sized = bars.filter(sizedBar);
    const element = sized[0] ?? label ?? bars[0] ?? (series[0]?.path as SVGGraphicsElement);
    parts.push({
      key: keyOf('column', i + 1), role: 'column', id: null, text: label ? drawnText(label) || null : null, number: i + 1, place: false,
      element, box: union(boxes),
      // A column of bars is outlined by its bars; one of points only, by a box around them and its category.
      outline: sized.length > 0 ? sized : [label ?? plot],
      with: [...bars, ...texts, ...(label ? [label] : []), ...(tick ? [tick] : [])], within: [],
    });
  }
  return partsMap(parts);
}

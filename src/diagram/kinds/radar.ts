/*
 * Reads a radar chart. In Mermaid 11.16 to 12.4:
 *
 *   line.radarAxisLine, text.radarAxisLabel   one pair per axis, in the order written
 *   .radarCurve-<k>                            a path (a polygon with `graticule polygon`) per
 *                                              curve, k its place in the source from 0; a curve
 *                                              with as many values as axes only
 *   g > rect.radarLegendBox-<k>, text          a legend row per curve, drawn or not (none with
 *                                              `showLegend false`)
 *
 * The IDs are in the source only (`axis m["Math"], s` and `curve a["Alice"]{…}`; one without a
 * label shows its ID), so the axes and curves the source writes must be those drawn, with the
 * same texts; otherwise the chart is not read.
 *
 * Parts: an "axis" per axis and a "curve" per curve, named by ID or text; `#n` counts the curves
 * in the order written. A curve drawn as a legend row only (its values do not match the axes) is
 * that row. Items cannot be used.
 */

import { boxer, drawnText, keyOf, ownElements, partsMap, union, type DiagramMap, type Part } from './common.js';
import { sourceLines } from './drawn.js';

interface Named {
  id: string;
  label: string | null;
}

/** The axes and curves a radar chart's source writes, in order, or `null` when it cannot be read. */
function written(source: string): { axes: Named[]; curves: Named[] } | null {
  const lines = sourceLines(source, /^radar-beta\b/);
  if (!lines) return null;
  const body = lines.map((l) => l.text).join('\n');
  const axes: Named[] = [];
  const curves: Named[] = [];
  const name = String.raw`([^\s,\[\]{}"]+)\s*(?:\[\s*"((?:[^"\\]|\\.)*)"\s*\])?`;
  const label = (s: string | undefined) => (s === undefined ? null : s.replace(/\\(.)/g, '$1'));
  for (const m of body.matchAll(/^\s*axis\b([^\n]*)/gm)) {
    for (const a of (m[1] ?? '').matchAll(new RegExp(`${name}\\s*(?:,|$)`, 'g'))) axes.push({ id: a[1] as string, label: label(a[2]) });
  }
  for (const m of body.matchAll(/^\s*curve\b((?:[^{}\n]*\{[^}]*\}\s*,?)*)/gm)) {
    for (const c of (m[1] ?? '').matchAll(new RegExp(`${name}\\s*\\{[^}]*\\}`, 'g'))) curves.push({ id: c[1] as string, label: label(c[2]) });
  }
  return { axes, curves };
}

const same = (a: string, b: string) => a.replace(/\s+/g, ' ').trim() === b;

export function readRadar(svg: SVGSVGElement, source: string): DiagramMap | null {
  const lines = ownElements<SVGLineElement>(svg, 'line.radarAxisLine');
  const labels = ownElements<SVGTextElement>(svg, 'text.radarAxisLabel');
  if (lines.length === 0 || labels.length !== lines.length) return null;
  const numbered = (selector: string, pattern: RegExp) => {
    const out = new Map<number, SVGGraphicsElement>();
    for (const el of ownElements<SVGGraphicsElement>(svg, selector)) {
      const k = pattern.exec(el.getAttribute('class') ?? '')?.[1];
      if (k !== undefined && !out.has(Number(k))) out.set(Number(k), el);
    }
    return out;
  };
  const curveOf = numbered('[class*="radarCurve-"]', /(?:^|\s)radarCurve-(\d+)(?:\s|$)/);
  const rowOf = new Map<number, SVGGElement>();
  for (const [k, mark] of numbered('rect[class*="radarLegendBox-"]', /(?:^|\s)radarLegendBox-(\d+)(?:\s|$)/)) {
    if (mark.parentElement instanceof SVGGElement) rowOf.set(k, mark.parentElement);
  }

  const read = written(source);
  if (!read || read.axes.length !== lines.length) return null;
  if (!read.axes.every((a, i) => same(a.label ?? a.id, drawnText(labels[i])))) return null;
  if ([...curveOf.keys()].some((k) => k >= read.curves.length)) return null;
  for (const [k, row] of rowOf) {
    const c = read.curves[k];
    if (!c || !same(c.label ?? c.id, drawnText(row.querySelector('text')))) return null;
  }

  const box = boxer(svg);
  const parts: Part[] = read.axes.map((a, i) => {
    const line = lines[i] as SVGLineElement;
    const label = labels[i] as SVGTextElement;
    return {
      key: keyOf('axis', i + 1), role: 'axis', id: a.id, text: drawnText(label) || null, number: null, place: false,
      element: line, box: union([box(line), box(label)]), outline: [line], with: [line, label], within: [],
    };
  });
  for (const [k, c] of read.curves.entries()) {
    const curve = curveOf.get(k) ?? null;
    const row = rowOf.get(k) ?? null;
    // A curve of zeros is drawn as a point: its legend row stands for it.
    const drawn = curve ? box(curve) : null;
    const flat = drawn !== null && drawn.x1 - drawn.x0 < 1 && drawn.y1 - drawn.y0 < 1;
    const element = (flat ? row : null) ?? curve ?? row;
    // A curve drawn nowhere (its values do not match the axes, with no legend) would leave a gap in the numbers.
    if (!element) return null;
    parts.push({
      key: keyOf('curve', k + 1), role: 'curve', id: c.id, text: row ? drawnText(row.querySelector('text')) || null : null, number: k + 1, place: false,
      element, box: box(element), outline: [element], with: [...(curve ? [curve] : []), ...(row ? [row] : [])], within: [],
    });
  }
  return partsMap(parts);
}

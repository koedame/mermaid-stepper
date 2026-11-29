/*
 * Reads a quadrant chart. In Mermaid 11.16 to 12.4:
 *
 *   g.quadrants > g.quadrant × 4    quadrant-1 (top right), -2 (top left), -3 (bottom left), -4
 *                                   (bottom right): a rect and a text (empty when none is written)
 *   g.data-points > g.data-point    a circle and a text per point, in the REVERSE of the order
 *                                   written (Mermaid puts each new point in front of the others)
 *
 * The points are matched to those the source writes by their text and their place (a point's
 * [x, y] is where its circle is in the square of the quadrants), so that two points of the same
 * text are told apart. When the source's points are not those drawn, the chart is not read.
 *
 * `#n` counts the points in the order written. Points and quadrants are both places (items wait by
 * a quadrant's name); a quadrant is the chart's background, and cannot be hidden.
 */

import { boxer, centre, drawnText, keyOf, ownElements, partsMap, union, type DiagramMap, type Part } from './common.js';
import { sourceLines } from './drawn.js';

/** The points a quadrant chart's source writes, in order, or `null` when it cannot be read. */
function points(source: string): { text: string; x: number; y: number }[] | null {
  const body = sourceLines(source, /^quadrantChart\b/);
  if (!body) return null;
  const out: { text: string; x: number; y: number }[] = [];
  for (const { text } of body) {
    // A point: its text (quoted, or up to its class or the colon), then its place, `: [x, y]`.
    const at = /:\s*\[\s*([\d.]+)\s*,\s*([\d.]+)\s*\]/.exec(text);
    if (!at) continue;
    let name = text.slice(0, at.index);
    const cls = name.indexOf(':::');
    if (cls >= 0) name = name.slice(0, cls);
    name = name.trim();
    const quoted = /^"`?([^"`]*)`?"$/.exec(name);
    if (!quoted && (name.includes(':') || name.includes('"'))) continue;
    out.push({ text: (quoted ? (quoted[1] as string) : name).replace(/\s+/g, ' ').trim(), x: Number(at[1]), y: Number(at[2]) });
  }
  return out;
}

export function readQuadrant(svg: SVGSVGElement, source: string): DiagramMap | null {
  const quadrants = ownElements<SVGGElement>(svg, 'g.quadrants > g.quadrant');
  if (quadrants.length !== 4) return null;
  const box = boxer(svg);
  const parts: Part[] = [];
  for (const [i, q] of quadrants.entries()) {
    const rect = q.querySelector<SVGRectElement>(':scope > rect');
    const label = q.querySelector<SVGTextElement>(':scope > text');
    const text = drawnText(label) || null;
    if (!rect) return null;
    // Items wait by its name, inside it, rather than around the whole quadrant (over the next one or the title).
    parts.push({
      key: keyOf('quadrant', i + 1), role: 'quadrant', id: null, text, number: null, place: true,
      element: rect, box: box(text && label ? label : rect), outline: [rect], with: [], within: [],
    });
  }
  const square = union(parts.map((p) => box(p.element)));
  const drawn = ownElements<SVGGElement>(svg, 'g.data-points > g.data-point').map((g) => {
    const circle = g.querySelector<SVGCircleElement>(':scope > circle');
    const c = circle ? centre(box(circle)) : null;
    const at = c ? [(c[0] - square.x0) / (square.x1 - square.x0), 1 - (c[1] - square.y0) / (square.y1 - square.y0)] : null;
    return { g, circle, text: drawnText(g.querySelector(':scope > text')), at };
  });

  // For each point written, the point drawn at its place with its text.
  const written = points(source);
  if (!written || written.length !== drawn.length) return null;
  const taken = new Set<number>();
  for (const [k, w] of written.entries()) {
    let best = -1;
    let bestD = Infinity;
    drawn.forEach((d, i) => {
      if (taken.has(i) || !d.at || d.text !== w.text) return;
      const dist = Math.hypot((d.at[0] as number) - w.x, (d.at[1] as number) - w.y);
      if (dist < bestD) {
        bestD = dist;
        best = i;
      }
    });
    const d = drawn[best];
    if (!d || !d.circle || bestD > 0.05) return null;
    taken.add(best);
    parts.push({
      key: keyOf('point', k + 1), role: 'point', id: null, text: d.text || null, number: k + 1, place: true,
      element: d.circle, box: box(d.circle), outline: [d.circle], with: [d.g], within: [],
    });
  }
  // The title and the axes' texts, which items keep off.
  return partsMap(parts, { titles: ownElements<SVGTextElement>(svg, 'g.title > text, g.labels > g.label > text').map(box) });
}

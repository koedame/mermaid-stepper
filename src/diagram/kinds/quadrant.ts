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
 * text are told apart. When the source's points are not those drawn, the points are read in the
 * order drawn, backwards, and `#n` cannot be used (their texts and places are still those drawn).
 *
 * `#n` counts the points in the order written. Points and quadrants are both places (items wait by
 * a quadrant's name, inside it: Mermaid writes the name at the top of a quadrant when the chart has
 * points, and then they wait under it); a quadrant is the chart's background, and cannot be hidden.
 */

import { boxer, centre, drawnText, keyOf, ownElements, partsMap, union, type DiagramMap, type Part } from './common.js';
import { entities, sourceLines } from './drawn.js';

/** A point a quadrant chart's source writes: its text and its place in the square, from 0 to 1. */
export interface QuadrantPoint {
  text: string;
  x: number;
  y: number;
}

/** The points a quadrant chart's source writes, in order, or `null` when it is not a quadrant chart. */
export function quadrantWritten(source: string): QuadrantPoint[] | null {
  const body = sourceLines(source, /^quadrantChart\b/);
  if (!body) return null;
  const out: QuadrantPoint[] = [];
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
    out.push({ text: entities(quoted ? (quoted[1] as string) : name).replace(/\s+/g, ' ').trim(), x: Number(at[1]), y: Number(at[2]) });
  }
  return out;
}

/** The room a row of items takes over a part: their height and the gaps around them. */
const ITEM_ROOM = 34;

/** For each point written, the index of the point drawn at its place with its text; `null` when one is not drawn. */
export function matched(written: QuadrantPoint[], drawn: { text: string; at: number[] | null }[]): number[] | null {
  if (written.length !== drawn.length) return null;
  // The points drawn, by their text, in the order drawn, and where the first not yet taken is.
  const byText = new Map<string, { points: number[]; from: number }>();
  drawn.forEach((d, i) => {
    if (!d.at) return;
    const group = byText.get(d.text);
    if (group) group.points.push(i);
    else byText.set(d.text, { points: [i], from: 0 });
  });
  const taken = new Uint8Array(drawn.length);
  const out: number[] = [];
  for (const w of written) {
    const group = byText.get(w.text);
    if (!group) return null;
    const { points } = group;
    let best = -1;
    let bestD = Infinity;
    // The first point at the very place is the one: the walk stops there.
    for (let k = group.from; k < points.length && bestD > 0; k++) {
      const i = points[k] as number;
      if (taken[i]) continue;
      const at = (drawn[i] as { at: number[] }).at;
      const dist = Math.hypot((at[0] as number) - w.x, (at[1] as number) - w.y);
      if (dist < bestD) {
        bestD = dist;
        best = i;
      }
    }
    if (best < 0 || bestD > 0.05) return null;
    taken[best] = 1;
    out.push(best);
    while (group.from < points.length && taken[points[group.from] as number]) group.from++;
  }
  return out;
}

export function readQuadrant(svg: SVGSVGElement, written: QuadrantPoint[] | null): DiagramMap | null {
  const quadrants = ownElements<SVGGElement>(svg, 'g.quadrants > g.quadrant');
  if (quadrants.length !== 4) return null;
  const box = boxer(svg);
  const parts: Part[] = [];
  for (const [i, q] of quadrants.entries()) {
    const rect = q.querySelector<SVGRectElement>(':scope > rect');
    const label = q.querySelector<SVGTextElement>(':scope > text');
    const text = drawnText(label) || null;
    if (!rect) return null;
    // Items wait by its name, inside it, rather than around the whole quadrant (over the next one or
    // the title). Over a name written at the top of its quadrant is the quadrant above, or the title:
    // there the place is a line under the name, a row of items below it, so that the items are between the two.
    const whole = box(rect);
    const name = text && label ? box(label) : null;
    const under = name !== null && name.y0 - whole.y0 < ITEM_ROOM;
    parts.push({
      key: keyOf('quadrant', i + 1), role: 'quadrant', id: null, text, number: null, place: true,
      element: rect, box: name === null ? whole : under ? { x0: name.x0, x1: name.x1, y0: name.y1 + ITEM_ROOM, y1: name.y1 + ITEM_ROOM + 1 } : name,
      outline: [rect], with: [], within: [],
    });
  }
  const square = union(parts.map((p) => box(p.element)));
  const drawn = ownElements<SVGGElement>(svg, 'g.data-points > g.data-point').map((g) => {
    const circle = g.querySelector<SVGCircleElement>(':scope > circle');
    const c = circle ? centre(box(circle)) : null;
    const at = c ? [(c[0] - square.x0) / (square.x1 - square.x0), 1 - (c[1] - square.y0) / (square.y1 - square.y0)] : null;
    return { g, circle, text: drawnText(g.querySelector(':scope > text')), at };
  });

  if (drawn.some((d) => !d.circle)) return null;
  // The points in the order written: matched with those the source writes by their texts and
  // places. When they cannot be, the points are still read (Mermaid draws them backwards), but
  // their numbers are not known.
  const order = written ? matched(written, drawn) : null;
  for (const [k, i] of (order ?? drawn.map((_, i) => drawn.length - 1 - i)).entries()) {
    const d = drawn[i] as (typeof drawn)[number];
    const circle = d.circle as SVGCircleElement;
    parts.push({
      key: keyOf('point', k + 1), role: 'point', id: null, text: d.text || null, number: k + 1, place: true,
      element: circle, box: box(circle), outline: [circle], with: [d.g], within: [],
    });
  }
  const doubt = order ? null : 'the points Mermaid drew could not be matched with those the source writes, so their order is not known';
  return partsMap(parts, { doubt, titles: ownElements<SVGTextElement>(svg, 'g.title > text, g.labels > g.label > text').map(box) });
}

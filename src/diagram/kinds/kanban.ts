/*
 * Reads a kanban board. In Mermaid 13 the ID is in data-id="n:<ID>" instead of the id attribute, and the
 * text is SVG text. In Mermaid 11.16 to 12.4, in the order written:
 *
 *   column  g.cluster#<svg>-<column ID> in g.sections: a rect and g.cluster-label (HTML text)
 *   card    g.node#<svg>-<card ID> in g.items: its box, its text in the first g.label, the ticket
 *           and the assignee in the next two (empty when not given), and a line for the priority
 *
 * A column or a card written with no ID takes its text as its ID (spaces kept). Cards are in the
 * column whose box holds their middle, and are drawn only while it is. Columns and cards are both
 * places items can be on; `#n` counts cards, over the whole board.
 */

import { afterSvgId, boxer, centre, drawnText, inside, isHandDrawn, keyOf, ownElements, partsMap, shapesIn, type DiagramMap, type Part } from './common.js';

function idOf(svg: SVGSVGElement, g: Element): string | null {
  const named = /^n:(.*)$/s.exec(g.getAttribute('data-id') ?? '');
  return named ? (named[1] as string) : afterSvgId(svg, g.id);
}

export function readKanban(svg: SVGSVGElement): DiagramMap | null {
  // A hand-drawn board has no shapes for its columns: it is not read.
  if (isHandDrawn(svg)) return null;
  const box = boxer(svg);
  const columns: Part[] = [];
  for (const g of ownElements<SVGGElement>(svg, 'g.sections > g.cluster')) {
    const id = idOf(svg, g);
    const shape = g.querySelector<SVGGraphicsElement>(':scope > rect');
    if (id === null || !shape) continue;
    columns.push({ key: keyOf('column', columns.length + 1), role: 'column', id, text: drawnText(g.querySelector('.cluster-label')) || null, number: null, place: true, element: shape, box: box(shape), outline: [shape], with: [g], within: [] });
  }

  const cards: Part[] = [];
  for (const g of ownElements<SVGGElement>(svg, 'g.items > g.node')) {
    const id = idOf(svg, g);
    if (id === null) continue;
    const label = g.querySelector(':scope > g.label');
    const shapes = shapesIn(g, ':scope > rect, :scope > path');
    const b = box(g);
    const col = columns.find((c) => inside(c.box, centre(b)));
    const n = cards.length + 1;
    cards.push({
      key: keyOf('card', n), role: 'card', id, text: drawnText(label) || null, number: n, place: true,
      element: shapes[0] ?? g, box: b, outline: shapes.length > 0 ? [shapes[0] as SVGGraphicsElement] : [g], with: [g], within: col ? [col.key] : [],
    });
  }
  if (columns.length + cards.length === 0) return null;
  return partsMap([...columns, ...cards]);
}

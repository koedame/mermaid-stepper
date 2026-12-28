/*
 * Reads an event model. In Mermaid 13 a frame's name is a <text> in the g.em-box, and a relation
 * is followed by the polygon of its arrowhead. In Mermaid 11.16 to 12.4, right under the svg:
 *
 *   lane      g.em-swimlane, from the top: a rect and a <text> with its label
 *   frame     g.em-box, in the order written: a rect and a foreignObject whose HTML starts with
 *             <b>name</b> (a long name is broken with "-" and <br>); data given with the frame
 *             follows in a <code>
 *   relation  path.em-relation, a straight line from the bottom (or top) side of one box to the
 *             top (or bottom) side of another
 *
 * Nothing names a frame or says where a relation goes: a frame is in the lane whose band holds it,
 * and each end of a relation is on the side of the box nearest it. A frame's text is the name it
 * shows (the name written, without its namespace); Mermaid takes no "-" in a name, so the "-" it
 * breaks a long name with is left out.
 *
 * `#n` counts the frames in the order written. A frame is drawn only while its lane is; a
 * relation, while both its ends are. Items follow the relations.
 */

import { boxer, centre, drawnText, endsOf, keyOf, ownElements, partsMap, pointsAlong, type DiagramEdge, type DiagramMap, type Link, type Part } from './common.js';
import { nearest } from './drawn.js';

export function readEventModeling(svg: SVGSVGElement): DiagramMap | null {
  const box = boxer(svg);
  const lanes: Part[] = ownElements<SVGGElement>(svg, 'g.em-swimlane').map((g, k) => {
    const rect = g.querySelector<SVGRectElement>(':scope > rect');
    return {
      key: keyOf('lane', k + 1), role: 'lane', id: null, text: drawnText(g.querySelector(':scope > text')) || null, number: null, place: false,
      element: rect ?? g, box: box(rect ?? g), outline: rect ? [rect] : [g], with: [g], within: [],
    };
  });
  const frames: Part[] = [];
  for (const g of ownElements<SVGGElement>(svg, 'g.em-box')) {
    const rect = g.querySelector<SVGRectElement>(':scope > rect');
    if (!rect) continue;
    const name = g.querySelector('foreignObject b') ?? g.querySelector(':scope > text');
    const b = box(rect);
    const y = centre(b)[1];
    const lane = lanes.find((l) => y >= l.box.y0 && y <= l.box.y1);
    const n = frames.length + 1;
    frames.push({
      key: keyOf('frame', n), role: 'frame', id: null, text: (name?.textContent ?? '').replace(/-/g, '').replace(/\s+/g, ' ').trim() || null, number: n,
      place: true, element: rect, box: b, outline: [rect], with: [g], within: lane ? [lane.key] : [],
    });
  }
  if (frames.length === 0) return null;

  const edges: DiagramEdge[] = [];
  const links: Link[] = [];
  let unmatched = 0;
  const boxes = frames.map((f) => f.box);
  const relations = ownElements<SVGPathElement>(svg, 'path.em-relation');
  for (const path of relations) {
    const [start, end] = endsOf(svg, path);
    const a = start ? nearest(boxes, start) : null;
    const b = end ? nearest(boxes, end) : null;
    if (!a || !b || a.index < 0 || b.index < 0 || a.index === b.index || Math.max(a.distance, b.distance) > 5) {
      unmatched++;
      continue;
    }
    const from = (frames[a.index] as Part).key;
    const to = (frames[b.index] as Part).key;
    const head = path.nextElementSibling;
    const heads = head instanceof SVGPolygonElement && head.getAttribute('data-id') === path.getAttribute('data-id') ? [head] : [];
    links.push({ from, to, with: [path, ...heads] });
    const points = pointsAlong(svg, path, 16, relations.length);
    edges.push({ from, to, get points() { return points(); }, box: box(path), element: path, markerStart: null, markerEnd: null });
  }
  const map = partsMap([...lanes, ...frames], { edges, links, containers: new Set(['lane']) });
  map.unmatched = unmatched;
  return map;
}

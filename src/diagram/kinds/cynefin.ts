/*
 * Reads a Cynefin diagram. In Mermaid 11.16 to 12.4:
 *
 *   g.cynefin-backgrounds > rect.cynefinDomain × 4   complex, complicated, chaotic, clear (always, in that order)
 *   path.cynefinConfusion                            the confusion domain, an ellipse in the middle
 *   g.cynefin-labels > text.cynefinDomainLabel × 5   "Complex" … "Confusion", in the same order
 *   g.cynefin-subtitles > text.cynefinSubtitle × 9   two for each of the four domains, one for confusion
 *   g.cynefin-items > g                              an item: rect.cynefinItem and text.cynefinItemText
 *                                                    (or a "+N more" badge, rect.cynefinItemOverflow)
 *   g.cynefin-arrows > path.cynefinArrowLine         a transition, from the middle of a domain to
 *                                                    the middle of another, then its text
 *
 * The items are drawn domain by domain in the order above, not as written, so they are put back in
 * the order written by reading the source (items in quotes, on the line of their domain or on the
 * lines after it; a line may end with a comment): a domain written twice keeps its last block's
 * items, confusion shows its first three and a "+N more" badge, and a transition from a domain to
 * itself is not drawn. When the items written are not those drawn, the diagram is not read.
 *
 * Parts: a "domain" per domain (a place, named by its text, where items wait by its name; the
 * background, so it cannot be hidden) and an "item" per item drawn, in its domain. They are not numbered. Items follow the
 * transitions between domains, or go in a straight line.
 */

import { boxer, centre, drawnText, endsOf, keyOf, ownElements, partsMap, pointsAlong, quoted, unasked, type DiagramEdge, type DiagramMap, type Part, type Point, type Why } from './common.js';
import { entities, sourceLines } from './drawn.js';

const DOMAINS = ['complex', 'complicated', 'chaotic', 'clear', 'confusion'] as const;
type Domain = (typeof DOMAINS)[number];
/** An item a Cynefin diagram's source writes that Mermaid draws: its domain and its text. */
export interface CynefinItem {
  domain: Domain;
  text: string;
}
/** How many items of the confusion domain Mermaid draws. */
const CONFUSION_ITEMS = 3;

/** The items a Cynefin diagram's source writes that Mermaid draws, in the order written, or `null` when it cannot be read. */
export function cynefinWritten(source: string): CynefinItem[] | null {
  const body = sourceLines(source, /^cynefin-beta\b/, { comments: true });
  if (!body) return null;
  const blocks: { domain: Domain; labels: string[] }[] = [];
  const last = new Map<Domain, { domain: Domain; labels: string[] }>();
  let current: { domain: Domain; labels: string[] } | null = null;
  const item = /\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')/y;
  for (const { text } of body) {
    let t = text.trim();
    const domain = /^(complex|complicated|chaotic|clear|confusion)(?![\w-])/.exec(t)?.[1] as Domain | undefined;
    if (domain) {
      t = t.slice(domain.length).trimStart();
      // A domain is followed by nothing or by its items; by an arrow, the line is a transition.
      if (t !== '' && t[0] !== '"' && t[0] !== "'") continue;
      current = { domain, labels: [] };
      blocks.push(current);
      last.set(domain, current);
    }
    // The items of the line: texts in quotes, one after another.
    item.lastIndex = 0;
    for (let m = item.exec(t); m && current; m = item.exec(t)) current.labels.push(entities((m[1] ?? m[2] ?? '').replace(/\\(.)/g, '$1')));
  }
  return blocks.filter((b) => last.get(b.domain) === b).flatMap((b) => (b.domain === 'confusion' ? b.labels.slice(0, CONFUSION_ITEMS) : b.labels).map((text) => ({ domain: b.domain, text: text.replace(/\s+/g, ' ').trim() })));
}

export function readCynefin(svg: SVGSVGElement, written: CynefinItem[] | null, why: Why = unasked): DiagramMap | null {
  const rects = ownElements<SVGRectElement>(svg, 'g.cynefin-backgrounds > rect.cynefinDomain');
  const confusion = ownElements<SVGPathElement>(svg, 'path.cynefinConfusion')[0];
  const labels = ownElements<SVGTextElement>(svg, 'g.cynefin-labels > text.cynefinDomainLabel');
  if (rects.length !== 4 || !confusion || labels.length !== 5) return null;
  const box = boxer(svg);
  const domains: Part[] = [...rects, confusion].map((shape, i) => ({
    key: keyOf('domain', i + 1), role: 'domain', id: null, text: drawnText(labels[i]) || null, number: null, place: true,
    // The background of the diagram: there is nothing of it alone to hide. Items wait by its name.
    element: shape, box: box(labels[i] as SVGTextElement), outline: [shape], with: [], within: [],
  }));

  // The items, drawn domain by domain, and the order written.
  const drawn = ownElements<SVGGElement>(svg, 'g.cynefin-items > g').filter((g) => !g.querySelector(':scope > rect.cynefinItemOverflow'));
  const list = written;
  if (!list) return null;
  if (list.length !== drawn.length) return why(`the source writes ${list.length} items Mermaid would draw, and it drew ${drawn.length}`);
  const byDomain = DOMAINS.flatMap((d) => list.filter((it) => it.domain === d));
  for (const [k, it] of byDomain.entries()) {
    const shown = drawnText((drawn[k] as SVGGElement).querySelector(':scope > text'));
    if (shown !== it.text) return why(`the item ${quoted(it.text)} of the source (in ${it.domain}) is drawn where Mermaid shows ${quoted(shown)}`);
  }
  const drawnAt = new Map(byDomain.map((it, k) => [it, k]));
  const parts: Part[] = list.map((it, n) => {
    const g = drawn[drawnAt.get(it) as number] as SVGGElement;
    const shape = g.querySelector<SVGRectElement>(':scope > rect') ?? g;
    return {
      key: keyOf('item', n + 1), role: 'item', id: null, text: it.text || null, number: null, place: false,
      element: shape, box: box(shape), outline: [shape], with: [g], within: [(domains[DOMAINS.indexOf(it.domain)] as Part).key],
    };
  });

  // The transitions, from the middle of a domain to the middle of another.
  const middles = domains.map((d) => centre(box(d.element)));
  const nearest = (p: Point): number => {
    let best = -1;
    let bestD = 2;
    middles.forEach((m, i) => {
      const d = Math.hypot(m[0] - p[0], m[1] - p[1]);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  };
  const edges: DiagramEdge[] = [];
  let unmatched = 0;
  const arrows = ownElements<SVGPathElement>(svg, 'path.cynefinArrowLine');
  for (const path of arrows) {
    // The ends now; the points along it when an item first follows it.
    const [start, end] = endsOf(svg, path);
    const from = start && end ? nearest(start) : -1;
    const to = start && end ? nearest(end) : -1;
    if (from < 0 || to < 0 || from === to) {
      unmatched++;
      continue;
    }
    const points = pointsAlong(svg, path, 24, arrows.length);
    edges.push({ from: (domains[from] as Part).key, to: (domains[to] as Part).key, get points() { return points(); }, box: box(path), element: path, markerStart: null, markerEnd: null });
  }
  // The title, the lines under the names of the domains and the texts of the transitions, which items keep off.
  const map = partsMap([...domains, ...parts], { edges, titles: ownElements<SVGTextElement>(svg, 'text.cynefinTitle, text.cynefinSubtitle, text.cynefinArrowLabel').map(box) });
  map.unmatched = unmatched;
  return map;
}

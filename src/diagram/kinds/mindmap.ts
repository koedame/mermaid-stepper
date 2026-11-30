/*
 * Reads a mindmap. In Mermaid 11.16 to 12.4 it is drawn with the renderer flowcharts use:
 *
 *   node    g.mindmap-node#<svg>-node_<n> in g.nodes (g.node, or g.rough-node with look: handDrawn);
 *           n counts the nodes in the order written, from 0 (the root). It holds its shape (a
 *           circle, a rect, a polygon or a path; a <g> of rough paths when hand-drawn; for a node
 *           written without a shape, path.node-bkg and the line under it) and g.label.
 *   branch  path[data-id=edge_<parent n>_<child n>] in g.edgePaths, drawn from the parent to the
 *           child, and an empty g.edgeLabel holding [data-id=edge_<parent n>_<child n>].
 *
 * The drawing keeps no trace of the IDs the source gives nodes (the `eq` of `eq[Equipment]`): they
 * are read from the source (`writtenNodes`), whose nodes come in the order of n. A node written without an ID (its
 * text alone, or a shape with nothing before it) is named by its text or its number. The first
 * node may be written on the first line, after `mindmap`. A text in quotes opens only where a quote
 * mark comes right after the mark that opens a shape (`a["…`), and runs to the next quote mark, on
 * that line or a later one; any other quote mark is text (`a[5" tall]`). When the source does not
 * give the nodes the drawing has, with the same parents and the texts drawn, the drawing is not read.
 *
 * `#n` counts the nodes, the root first. A node is drawn only while the node it branches from is;
 * items follow the branches.
 */

import { afterSvgId, boxer, distanceToBox, drawnText, keyOf, ownElements, partsMap, pointsAlong, quoted, unasked, type DiagramEdge, type DiagramMap, type Link, type Part, type Point, type Why } from './common.js';
import { outlineOf, showsText, sourceLines } from './drawn.js';

export interface WrittenNode {
  /** The ID written before its shape, or `null`. */
  id: string | null;
  /** The text written for it: what follows the mark of its shape, or the whole line without one. */
  text: string;
  /** The index of the node it branches from, or -1 for the root. */
  parent: number;
}

/** The mark that closes the shape each mark opens. */
const CLOSE: Record<string, string> = { '((': '))', '))': '((', '(-': '-)', '-)': '(-', '{{': '}}', '(': ')', ')': '(', '[': ']' };

/** The marks that open a node's shape, as Mermaid reads them after its ID. */
const OPEN = /(\(\(|\)\)|\(-|-\)|\{\{|\(|\)|\[)/;

/**
 * The nodes a mindmap's source writes, in order, with the node each branches from (the last node
 * before it that is indented less, as Mermaid finds it), or `null` when the source is not a mindmap.
 */
export function writtenNodes(source: string): WrittenNode[] | null {
  const lines = sourceLines(source, /^mindmap(?=\s|$)/, { inline: true });
  if (!lines) return null;
  const out: WrittenNode[] = [];
  /** The nodes a later node may branch from: the root, then each node indented more than the one before it. */
  const above: { index: number; indent: number }[] = [];
  /** The node whose text in quotes an earlier line opened and none has closed yet. */
  let open: WrittenNode | null = null;
  for (const { text } of lines) {
    if (open) {
      // The lines up to the next quote mark are that node's text.
      const close = text.indexOf('"');
      open.text += ` ${close < 0 ? text : text.slice(0, close)}`;
      if (close >= 0) open = null;
      continue;
    }
    if (text.trim() === '') continue;
    const rest = text.replace(/^\s+/, '');
    // An icon or the classes of the node before, or a comment after the first word of the diagram.
    if (/^::icon\(/.test(rest) || /^:::/.test(rest) || rest.startsWith('%%')) continue;
    const indent = text.length - rest.length;
    const shape = OPEN.exec(rest);
    let id: string | null = null;
    let written = rest.trim();
    let quoted = false;
    if (shape && /^[^([\n){}]*$/.test(rest.slice(0, shape.index))) {
      id = rest.slice(0, shape.index).trim() || null;
      written = rest.slice(shape.index + shape[0].length);
      // A quote mark right after the mark of the shape opens a text that runs to the next one.
      if (written.startsWith('"')) {
        const close = written.indexOf('"', 1);
        quoted = close < 0;
        written = written.slice(1, close < 0 ? undefined : close);
      } else {
        const end = CLOSE[shape[0]] as string;
        if (written.trimEnd().endsWith(end)) written = written.trimEnd().slice(0, -end.length);
      }
    }
    // The last node before it that is indented less: the nodes indented as much or more are closed
    // for good, so each is looked at once. The root holds every node, however it is indented.
    while (above.length > 1 && (above[above.length - 1] as { indent: number }).indent >= indent) above.pop();
    const node = { id, text: written, parent: above[above.length - 1]?.index ?? -1 };
    above.push({ index: out.length, indent });
    out.push(node);
    if (quoted) open = node;
  }
  return out;
}

/** The shape of a node: the first element in it that is not its label or the line under it. */
function shapeOf(node: SVGGElement): SVGGraphicsElement | null {
  for (const c of Array.from(node.children)) {
    if (c instanceof SVGGraphicsElement && !c.classList.contains('label') && c.localName !== 'line') return c;
  }
  return null;
}

export function readMindmap(svg: SVGSVGElement, written: WrittenNode[] | null, why: Why = unasked): DiagramMap | null {
  const box = boxer(svg);
  const byNumber = new Map<number, SVGGElement>();
  for (const g of ownElements<SVGGElement>(svg, 'g.nodes > g.mindmap-node')) {
    const n = /^node_(\d+)$/.exec(afterSvgId(svg, g.id) ?? '')?.[1];
    if (n !== undefined && !byNumber.has(Number(n))) byNumber.set(Number(n), g);
  }
  const count = byNumber.size;
  if (count === 0 || [...byNumber.keys()].some((n) => n >= count)) return null;

  // The branches, by the number of the node each leads to.
  const branches = new Map<number, { path: SVGPathElement; from: number }>();
  for (const path of ownElements<SVGPathElement>(svg, 'g.edgePaths > path[data-id]')) {
    const m = /^edge_(\d+)_(\d+)$/.exec(path.getAttribute('data-id') ?? '');
    const from = Number(m?.[1]);
    const to = Number(m?.[2]);
    if (m && byNumber.has(from) && byNumber.has(to) && !branches.has(to)) branches.set(to, { path, from });
  }
  const labels = new Map<string, SVGGElement>();
  for (const l of ownElements<SVGGElement>(svg, 'g.edgeLabels > g.edgeLabel')) {
    const id = l.querySelector('[data-id]')?.getAttribute('data-id');
    if (id) labels.set(id, l);
  }

  // The source must give the nodes drawn, each under the node it branches from in the drawing.
  if (!written) return null;
  if (written.length !== count) return why(`the source is read as ${written.length} ${written.length === 1 ? 'node' : 'nodes'}, and Mermaid drew ${count}`);
  for (let n = 1; n < count; n++) {
    const from = branches.get(n)?.from;
    if (from === (written[n] as WrittenNode).parent) continue;
    const text = (k: number | undefined) => (k === undefined ? 'no node' : quoted(drawnText(byNumber.get(k)?.querySelector(':scope > g.label'))));
    return why(`node #${n + 1} (${text(n)}) branches from ${text(from)} in the drawing, and from ${text((written[n] as WrittenNode).parent)} as the source is read`);
  }
  // As many nodes under the same nodes could still be other nodes: each must show the text written for it.
  for (let n = 0; n < count; n++) {
    const shown = drawnText(byNumber.get(n)?.querySelector(':scope > g.label'));
    const said = (written[n] as WrittenNode).text.replace(/\s+/g, ' ').trim();
    if (!showsText(shown, said)) return why(`node #${n + 1} shows ${quoted(shown)} in the drawing, and the source writes ${quoted(said)} for it`);
  }

  const parts: Part[] = [];
  for (let n = 0; n < count; n++) {
    const g = byNumber.get(n) as SVGGElement;
    const shape = shapeOf(g);
    const branch = branches.get(n);
    parts.push({
      key: keyOf('node', n + 1), role: 'node', id: (written[n] as WrittenNode).id, text: drawnText(g.querySelector(':scope > g.label')) || null,
      number: n + 1, place: true, element: shape ?? g, box: box(g), outline: outlineOf(shape), with: [g],
      within: branch ? [keyOf('node', branch.from + 1)] : [],
    });
  }

  const edges: DiagramEdge[] = [];
  const links: Link[] = [];
  for (const [to, { path, from }] of branches) {
    const a = keyOf('node', from + 1);
    const b = keyOf('node', to + 1);
    const label = labels.get(`edge_${from}_${to}`);
    links.push({ from: a, to: b, with: label ? [path, label] : [path] });
    const points = pointsAlong(svg, path, 16, branches.size);
    // Mermaid draws a branch from the parent; read it the other way if a version draws it from the child.
    let reversed: Point[] | null = null;
    edges.push({
      from: a, to: b, box: box(path), element: path, markerStart: null, markerEnd: null,
      get points() {
        const p = points();
        if (p.length < 2) return p;
        if (reversed === null) {
          const start = p[0] as Point;
          reversed = distanceToBox((parts[to] as Part).box, start) < distanceToBox((parts[from] as Part).box, start) ? p.slice().reverse() : p;
        }
        return reversed;
      },
    });
  }
  return partsMap(parts, { edges, links });
}

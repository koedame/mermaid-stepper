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
 * are read from the source, whose nodes come in the order of n. A node written without an ID (its
 * text alone, or a shape with nothing before it) is named by its text or its number. When the
 * source does not give the nodes the drawing has, with the same parents, the drawing is not read.
 *
 * `#n` counts the nodes, the root first. A node is drawn only while the node it branches from is;
 * items follow the branches.
 */

import { afterSvgId, boxer, distanceToBox, drawnText, keyOf, ownElements, partsMap, pointsAlong, type DiagramEdge, type DiagramMap, type Link, type Part, type Point } from './common.js';
import { outlineOf, sourceLines } from './drawn.js';

interface WrittenNode {
  /** The ID written before its shape, or `null`. */
  id: string | null;
  /** The index of the node it branches from, or -1 for the root. */
  parent: number;
}

/** The marks that open a node's shape, as Mermaid reads them after its ID. */
const OPEN = /(\(\(|\)\)|\(-|-\)|\{\{|\(|\)|\[)/;

/**
 * The nodes a mindmap's source writes, in order, with the node each branches from (the last node
 * before it that is indented less, as Mermaid finds it), or `null` when the source is not a mindmap.
 */
export function writtenNodes(source: string): WrittenNode[] | null {
  const lines = sourceLines(source, /^mindmap$/);
  if (!lines) return null;
  const out: WrittenNode[] = [];
  const indents: number[] = [];
  for (const { text } of lines) {
    if (text.trim() === '') continue;
    const rest = text.replace(/^\s+/, '');
    // An icon or the classes of the node before.
    if (/^::icon\(/.test(rest) || /^:::/.test(rest)) continue;
    const indent = text.length - rest.length;
    const open = OPEN.exec(rest);
    let id: string | null = null;
    if (open && /^[^([\n){}]*$/.test(rest.slice(0, open.index))) id = rest.slice(0, open.index).trim() || null;
    let parent = -1;
    for (let k = out.length - 1; k >= 0; k--) {
      if ((indents[k] as number) < indent || k === 0) {
        parent = k;
        break;
      }
    }
    out.push({ id, parent });
    indents.push(out.length === 1 ? -Infinity : indent);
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

export function readMindmap(svg: SVGSVGElement, source: string): DiagramMap | null {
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
  const written = writtenNodes(source);
  if (!written || written.length !== count) return null;
  for (let n = 1; n < count; n++) if (branches.get(n)?.from !== (written[n] as WrittenNode).parent) return null;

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
    const points = pointsAlong(svg, path);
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

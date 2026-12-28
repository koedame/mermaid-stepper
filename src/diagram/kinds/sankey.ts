/*
 * Reads a Sankey diagram. In Mermaid 11.16 to 12.4:
 *
 *   g.nodes > g.node > rect        one per node, in the order the source first names each
 *   g.node-labels > text           one per node, the same order: the name, then (showValues, the
 *                                  default) a line break and the value; with labelStyle "outlined",
 *                                  two (sankey-label-bg and sankey-label-fg)
 *   g.links > g.link > path        one per row of the source, in its order: the middle line of the
 *                                  flow (one cubic curve), as thick as its stroke-width
 *
 * The ids of nodes and gradients count over the whole page, so they are not used. The ends of a
 * flow are the nodes its middle line starts and ends on (the right side of one, the left side of
 * the other); when the source's rows name other ends, the diagram is not read.
 *
 * Parts: a "node" per node (a place, named by its text in quotes: the source has no IDs) and a
 * "flow" per flow, drawn only while both its nodes are. `#n` counts the flows in the order of the
 * rows. Items follow the flows.
 */

import { boxer, distanceToBox, keyOf, ownElements, partsMap, quoted, unasked, rootTransform, type DiagramEdge, type DiagramMap, type Part, type Point, type Why } from './common.js';
import { sourceLines } from './drawn.js';

/** A field of a CSV row: what it says, and where it is in the row (`start` to `end`, quotes and all). */
export interface CsvField {
  text: string;
  start: number;
  end: number;
  quoted: boolean;
}

/** The fields of one CSV row, as Mermaid's grammar reads them (quotes, "" for a quote), with where each is, or `null`. */
export function csvFields(line: string): CsvField[] | null {
  const out: CsvField[] = [];
  let i = 0;
  for (;;) {
    const start = i;
    if (line[i] === '"') {
      let v = '';
      for (i++; ; i++) {
        if (i >= line.length) return null;
        if (line[i] === '"' && line[i + 1] === '"') {
          v += '"';
          i++;
        } else if (line[i] === '"') break;
        else v += line[i];
      }
      i++;
      out.push({ text: v, start, end: i, quoted: true });
      if (i < line.length && line[i] !== ',') return null;
    } else {
      const end = line.indexOf(',', i);
      i = end < 0 ? line.length : end;
      out.push({ text: line.slice(start, i), start, end: i, quoted: false });
    }
    if (i >= line.length) return out;
    i++;
  }
}

const csv = (line: string): string[] | null => csvFields(line)?.map((f) => f.text) ?? null;

/**
 * The rows of a Sankey diagram's source, as the places of their two nodes in the order the nodes
 * are first named (the order Mermaid draws them in, whatever it makes of their names), with how
 * many nodes there are; `null` when the source cannot be read.
 */
export function sankeyWritten(source: string, why: Why = unasked): SankeyWritten | null {
  const body = sourceLines(source, /^sankey(?:-beta)?$/);
  if (!body) return null;
  const names = new Map<string, number>();
  const node = (name: string) => {
    const n = name.trim();
    if (!names.has(n)) names.set(n, names.size);
    return names.get(n) as number;
  };
  const ends: [number, number][] = [];
  for (const { text, line } of body) {
    if (text.trim() === '') continue;
    const f = csv(text.trim());
    if (!f || f.length !== 3) return why(`line ${line} of the source is not read as a flow (a source, a target and a value, with commas between them)`);
    ends.push([node(f[0] as string), node(f[1] as string)]);
  }
  return { ends, nodes: names.size };
}

/** The middle line of a flow: one cubic curve "M x0,y0 C x1,y1 x2,y2 x3,y3", or `null` for another shape. */
function cubic(path: SVGPathElement): [Point, Point, Point, Point] | null {
  const n = '([-+]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][-+]?\\d+)?)';
  const m = new RegExp(`^\\s*M\\s*${n}[\\s,]+${n}\\s*C\\s*${n}[\\s,]+${n}[\\s,]+${n}[\\s,]+${n}[\\s,]+${n}[\\s,]+${n}\\s*$`).exec(path.getAttribute('d') ?? '');
  const v = m ? m.slice(1).map(Number) : [];
  if (!m || !v.every(Number.isFinite)) return null;
  return [[v[0], v[1]], [v[2], v[3]], [v[4], v[5]], [v[6], v[7]]] as [Point, Point, Point, Point];
}

/** `count` points (at least 2) along a cubic curve, from its first point to its last, computed from its four points (asking the browser for each is slow with many flows). */
function along(q: [Point, Point, Point, Point], count: number): Point[] {
  const out: Point[] = [];
  for (let k = 0; k < count; k++) {
    const t = k / (count - 1);
    const u = 1 - t;
    const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t] as const;
    out.push([w[0] * q[0][0] + w[1] * q[1][0] + w[2] * q[2][0] + w[3] * q[3][0], w[0] * q[0][1] + w[1] * q[1][1] + w[2] * q[2][1] + w[3] * q[3][1]]);
  }
  return out;
}

/** What a Sankey diagram's source writes: the nodes at the ends of each row, by their places in the order first named, and how many nodes there are. */
export interface SankeyWritten {
  ends: [number, number][];
  nodes: number;
}

export function readSankey(svg: SVGSVGElement, written: SankeyWritten | null, why: Why = unasked): DiagramMap | null {
  const groups = ownElements<SVGGElement>(svg, 'g.nodes > g.node');
  const all = ownElements<SVGTextElement>(svg, 'g.node-labels > text');
  const front = all.filter((t) => t.classList.contains('sankey-label-fg'));
  const back = all.filter((t) => t.classList.contains('sankey-label-bg'));
  const labels = front.length > 0 ? front : all;
  if (groups.length === 0 || labels.length !== groups.length) return null;
  const box = boxer(svg);
  const nodes: Part[] = [];
  for (const [i, g] of groups.entries()) {
    const rect = g.querySelector<SVGRectElement>(':scope > rect');
    if (!rect) return null;
    const label = labels[i] as SVGTextElement;
    // The name is the first line of the label; the value, on the next, is not compared.
    const named = /^node:(.*)$/s.exec(g.getAttribute('data-id') ?? '');
    const name = named ? (named[1] as string).trim() : ((label.textContent ?? '').split('\n')[0]?.replace(/\s+/g, ' ').trim() ?? '');
    nodes.push({
      key: keyOf('node', i + 1), role: 'node', id: null, text: name || null, number: null, place: true,
      element: rect, box: box(rect), outline: [rect], with: [g, label, ...(back[i] ? [back[i] as SVGTextElement] : [])], within: [],
    });
  }

  // The flows, with their ends where their middle lines start and end.
  const toRoot = rootTransform(svg);
  const at = (p: Point): Part | null => {
    let best: Part | null = null;
    let bestD = 1;
    for (const n of nodes) {
      const d = distanceToBox(n.box, p);
      if (d < bestD) {
        bestD = d;
        best = n;
      }
    }
    return best;
  };
  const links = ownElements<SVGGElement>(svg, 'g.links > g.link');
  if (written && (written.ends.length !== links.length || written.nodes !== nodes.length)) return why(`the source writes ${written.ends.length} flows between ${written.nodes} nodes, and Mermaid drew ${links.length} between ${nodes.length}`);
  const flows: Part[] = [];
  const edges: DiagramEdge[] = [];
  for (const [k, g] of links.entries()) {
    const path = g.querySelector<SVGPathElement>(':scope > path');
    const curve = path ? cubic(path) : null;
    if (!path || !curve) return null;
    const map = toRoot(path);
    const q = curve.map((p) => map(p[0], p[1])) as [Point, Point, Point, Point];
    const from = at(q[0]);
    const to = at(q[3]);
    if (!from || !to) return null;
    const row = written?.ends[k];
    if (row && (nodes[row[0]] !== from || nodes[row[1]] !== to)) return why(`flow #${k + 1} is drawn from ${quoted(from.text ?? '')} to ${quoted(to.text ?? '')}, and row ${k + 1} of the source goes from ${quoted(nodes[row[0]]?.text ?? '')} to ${quoted(nodes[row[1]]?.text ?? '')}`);
    const xs = q.map((p) => p[0]);
    const ys = q.map((p) => p[1]);
    const b = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
    let points: Point[] | null = null;
    const length = Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1]);
    edges.push({ from: from.key, to: to.key, get points() { return (points ??= along(q, Math.max(8, Math.min(48, Math.round(length / 8))))); }, box: b, element: path, markerStart: null, markerEnd: null });
    flows.push({
      key: keyOf('flow', k + 1), role: 'flow', id: null, text: null, number: k + 1, place: false,
      element: path, box: b, outline: [path], with: [g], within: [from.key, to.key],
    });
  }
  return partsMap([...nodes, ...flows], { edges });
}

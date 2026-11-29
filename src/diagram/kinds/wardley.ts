/*
 * Reads a Wardley map. In Mermaid 11.16 to 12.4, in g.wardley-map:
 *
 *   g.wardley-pipelines > rect.wardley-pipeline-box   around the components of a pipeline
 *   g.wardley-pipeline-links > line.wardley-pipeline-evolution-link
 *                                                    the dashed line between two components of a
 *                                                    pipeline, inside its box
 *   g.wardley-links > line.wardley-link              a link, in the order written, for each link
 *                                                    drawn; then text.wardley-link-label for each
 *                                                    of those that has a label, in the same order
 *   g.wardley-trends > line.wardley-trend            an `evolve`, from the centre of its component
 *   g.wardley-nodes > g.wardley-node.wardley-node--<anchor | component | pipeline-component>
 *                                                    an anchor is its <text>; a component has a
 *                                                    circle (a rect when it holds a pipeline), maybe
 *                                                    rings around it, and its <text>
 *
 * Mermaid keeps the nodes in a map: the anchors first, then the components, then the components
 * of pipelines, each name once (written again, it stays where it was first). It draws a link only
 * between two nodes it has, and not from a pipeline's component to its own components. The source
 * is read (`wardleyWritten`) to number the components in the order it writes them, and to know the
 * ends of each link and the pipeline of each component. When it does not give the nodes drawn in
 * that order, the parts are read from the drawing alone (a pipeline's components are those in its
 * box), and only their numbers cannot be used. Where the links drawn are not those the source
 * gives, each end of a link is the node nearest it.
 *
 * `#n` counts the components (those of pipelines too) in the order written; anchors are named by
 * their text. A pipeline's component is drawn only while the component holding the pipeline is;
 * a link, while both its ends are. Items follow the links.
 */

import { boxer, centre, drawnText, endsOf, inside, keyOf, ownElements, partsMap, pointsAlong, type Box, type DiagramEdge, type DiagramMap, type Link, type Part, type Point } from './common.js';
import { nearest, sourceLines } from './drawn.js';

type Kind = 'anchor' | 'component' | 'pipeline-component';

/** The nodes of a Wardley map in the order Mermaid draws them, and its links as Mermaid draws them. */
export interface WardleyWritten {
  nodes: WrittenNode[];
  links: { from: string; to: string; labelled: boolean }[];
}

interface WrittenNode {
  /** How Mermaid knows it: its name, or "<pipeline>_<name>" in a pipeline. */
  id: string;
  name: string;
  kind: Kind;
  /** The name of the component whose pipeline it is in. */
  pipeline: string | null;
  /** The line it is first written on. */
  line: number;
}

const NOT_LINKS = /^(evolve|title|note|annotation|annotations|accelerator|deaccelerator|size|evolution|label)\b/;
/** The arrows of a link with no label, and the ends of one with a label (`+'label'>`). */
const ARROWS = ['-.->', '->', '+<>', '+>', '+<'];
const LABEL_ENDS = ['<>', '>', '<'];

/*
 * The lines of a Wardley map are read once from end to end, however long they are: a name is in
 * quotes, or runs up to the mark that ends it, and holds no quote mark or square bracket.
 */
const clean = (s: string): string => s.replace(/\s+/g, ' ').trim();
const plain = (s: string): boolean => !/["[\]]/.test(s) && s.trim() !== '';

/** The name of `<word> <name> [`, as an anchor or a component is written, or `null`. */
function declared(t: string, word: string): string | null {
  if (!t.startsWith(word) || !/^\s/.test(t.slice(word.length, word.length + 1))) return null;
  const r = t.slice(word.length).trimStart();
  if (r.startsWith('"')) {
    const end = r.indexOf('"', 1);
    return end > 0 && r.slice(end + 1).trimStart().startsWith('[') ? clean(r.slice(1, end)) : null;
  }
  const end = r.indexOf('[');
  return end > 0 && plain(r.slice(0, end)) ? clean(r.slice(0, end)) : null;
}

/** The name of `pipeline <name> [{]`, or `null`. */
function pipelineName(t: string): string | null {
  if (!t.startsWith('pipeline') || !/^\s/.test(t.slice(8, 9))) return null;
  let r = t.slice(8).trim();
  if (r.endsWith('{')) r = r.slice(0, -1).trimEnd();
  if (r.startsWith('"')) return r.length >= 2 && r.indexOf('"', 1) === r.length - 1 ? clean(r.slice(1, -1)) : null;
  return plain(r) ? clean(r) : null;
}

/** The arrow at `i`: how long it is, and the label written in it (`null` for an arrow without one); or `null`. */
function arrowAt(t: string, i: number): { length: number; label: string | null } | null {
  for (const a of ARROWS) if (t.startsWith(a, i)) return { length: a.length, label: null };
  if (!t.startsWith("+'", i)) return null;
  const close = t.indexOf("'", i + 2);
  if (close < 0) return null;
  const end = LABEL_ENDS.find((e) => t.startsWith(e, close + 1));
  return end === undefined ? null : { length: close + 1 + end.length - i, label: t.slice(i + 2, close) };
}

/** The two names of `<name> <arrow> <name> [; label]`, the first arrow after the first name, or `null`. */
function linkOf(t: string): { from: string; to: string; labelled: boolean } | null {
  let from: string;
  let at = -1;
  let arrow: ReturnType<typeof arrowAt> = null;
  if (t.startsWith('"')) {
    const end = t.indexOf('"', 1);
    if (end < 0) return null;
    from = t.slice(1, end);
    at = end + 1;
    while (at < t.length && /\s/.test(t[at] as string)) at++;
    arrow = arrowAt(t, at);
  } else {
    for (let i = 1; i < t.length && !arrow; i++) {
      if (t[i] === '-' || t[i] === '+') {
        arrow = arrowAt(t, i);
        at = i;
      }
    }
    from = t.slice(0, at);
    if (!plain(from)) return null;
  }
  if (!arrow) return null;
  const r = t.slice(at + arrow.length).trimStart();
  let to: string;
  let annotated: boolean;
  if (r.startsWith('"')) {
    const end = r.indexOf('"', 1);
    if (end < 0) return null;
    const rest = r.slice(end + 1).trimStart();
    if (rest !== '' && !rest.startsWith(';')) return null;
    to = r.slice(1, end);
    annotated = rest !== '';
  } else {
    const semi = r.indexOf(';');
    to = semi < 0 ? r : r.slice(0, semi);
    if (!plain(to)) return null;
    annotated = semi >= 0;
  }
  // A label in the arrow wins over one after `;`, and Mermaid draws no text for an empty one.
  return { from: clean(from), to: clean(to), labelled: arrow.label !== null ? arrow.label !== '' : annotated };
}

/** The nodes of a Wardley map in the order Mermaid draws them, and its links as Mermaid draws them, or `null`. */
export function wardleyWritten(source: string): WardleyWritten | null {
  const lines = sourceLines(source, /^wardley-beta$/);
  if (!lines) return null;
  const anchors = new Map<string, WrittenNode>();
  const components = new Map<string, WrittenNode>();
  const inPipelines = new Map<string, WrittenNode>();
  const links: { from: string; to: string; labelled: boolean }[] = [];
  let pipeline: string | null = null;
  for (const { text, line } of lines) {
    const t = text.trim();
    if (t === '') continue;
    if (pipeline !== null && t === '}') {
      pipeline = null;
      continue;
    }
    const anchor = declared(t, 'anchor');
    if (anchor !== null) {
      if (!anchors.has(anchor)) anchors.set(anchor, { id: anchor, name: anchor, kind: 'anchor', pipeline: null, line });
      continue;
    }
    const opened = pipelineName(t);
    if (opened !== null) {
      pipeline = opened;
      continue;
    }
    const name = declared(t, 'component');
    if (name !== null) {
      if (pipeline !== null) {
        const id = `${pipeline}_${name}`;
        if (!inPipelines.has(id)) inPipelines.set(id, { id, name, kind: 'pipeline-component', pipeline, line });
      } else if (!components.has(name)) components.set(name, { id: name, name, kind: 'component', pipeline: null, line });
      continue;
    }
    const link = NOT_LINKS.test(t) ? null : linkOf(t);
    if (link) links.push(link);
  }
  // An anchor and a component of the same name are one node, where the anchor is.
  const nodes = new Map<string, WrittenNode>();
  for (const n of [...anchors.values(), ...components.values(), ...inPipelines.values()]) if (!nodes.has(n.id)) nodes.set(n.id, n);
  const resolve = (name: string): string => {
    if (nodes.has(name)) return name;
    for (const n of nodes.values()) if (n.name === name) return n.id;
    return name;
  };
  return {
    nodes: [...nodes.values()],
    links: links.map((l) => ({ from: resolve(l.from), to: resolve(l.to), labelled: l.labelled })).filter((l) => nodes.has(l.from) && nodes.has(l.to) && nodes.get(l.from)?.pipeline !== l.to),
  };
}

const KIND_CLASS = /\bwardley-node--(anchor|component|pipeline-component)\b/;

export function readWardley(svg: SVGSVGElement, read: WardleyWritten | null): DiagramMap | null {
  const box = boxer(svg);
  const groups = ownElements<SVGGElement>(svg, 'g.wardley-nodes > g.wardley-node');
  if (groups.length === 0) return null;
  const drawn = groups.map((g) => {
    const kind = (KIND_CLASS.exec(g.getAttribute('class') ?? '')?.[1] ?? 'component') as Kind;
    // The shape a link ends at: the circle (not the rings of a decoration) or the square of a pipeline.
    const core = g.querySelector<SVGGraphicsElement>(':scope > circle:not([class]), :scope > rect');
    return { g, kind, text: drawnText(g.querySelector(':scope > text.wardley-node-label')), core, coreBox: core ? box(core) : box(g) };
  });
  // The source must give the nodes drawn, in the order drawn; when it does not, the parts are read
  // from the drawing alone, and only their numbers cannot be used.
  const matched = read !== null && read.nodes.length === drawn.length && read.nodes.every((n, i) => n.name === drawn[i]?.text && (n.kind === drawn[i]?.kind || n.kind === 'anchor'));
  const written = matched ? read : null;

  // Components are numbered in the order the source writes them (in the order drawn without it).
  const byLine = drawn.map((_, i) => i).filter((i) => drawn[i]?.kind !== 'anchor');
  if (written) byLine.sort((a, b) => (written.nodes[a] as WrittenNode).line - (written.nodes[b] as WrittenNode).line);
  const number = new Map(byLine.map((i, k) => [i, k + 1]));
  let anchors = 0;
  const parts: Part[] = drawn.map((d, i) => {
    const n = number.get(i);
    return {
      key: n === undefined ? keyOf('anchor', ++anchors) : keyOf('component', n), role: n === undefined ? 'anchor' : 'component', id: null,
      text: d.text || null, number: n ?? null, place: true, element: d.core ?? d.g, box: d.coreBox,
      outline: [d.core ?? d.g], with: [d.g], within: [],
    };
  });
  // A pipeline's components are in the component holding it.
  const holders = new Map<string, number>();
  written?.nodes.forEach((h, i) => { if (h.kind === 'component' && !holders.has(h.id)) holders.set(h.id, i); });
  written?.nodes.forEach((n, i) => {
    if (n.kind !== 'pipeline-component') return;
    const holder = n.pipeline === null ? -1 : holders.get(n.pipeline) ?? -1;
    if (holder >= 0) (parts[i] as Part).within = [(parts[holder] as Part).key];
  });
  // An `evolve` goes with its component, and a pipeline's box with the component holding it.
  const near = (a: Point | null, b: Point) => a !== null && Math.hypot(a[0] - b[0], a[1] - b[1]) < 1;
  for (const t of ownElements<SVGLineElement>(svg, 'g.wardley-trends > line.wardley-trend')) {
    const [start] = endsOf(svg, t);
    const owner = parts.find((p, i) => drawn[i]?.core && near(start, centre(p.box)));
    owner?.with.push(t);
  }
  for (const r of ownElements<SVGRectElement>(svg, 'g.wardley-pipelines > rect.wardley-pipeline-box')) {
    const b = box(r);
    const squares = parts.map((p, i) => (drawn[i]?.core?.localName === 'rect' ? p.box : null));
    const owner = nearest(squares, centre(b));
    if (owner.index < 0 || owner.distance >= 40) continue;
    const holder = parts[owner.index] as Part;
    holder.with.push(r);
    // The dashed lines between the components of the pipeline are drawn in its box, and go with it.
    for (const l of ownElements<SVGLineElement>(svg, 'g.wardley-pipeline-links > line.wardley-pipeline-evolution-link')) {
      const [a, z] = endsOf(svg, l);
      if (a && z && inside(b, [(a[0] + z[0]) / 2, (a[1] + z[1]) / 2])) holder.with.push(l);
    }
    // Without the source, a pipeline's components are those drawn in its box.
    if (!written) drawn.forEach((d, i) => { if (d.kind === 'pipeline-component' && inside(b, centre(d.coreBox))) (parts[i] as Part).within = [holder.key]; });
  }

  // Links: the n-th line is the n-th link the source writes that Mermaid draws.
  const lines = ownElements<SVGLineElement>(svg, 'g.wardley-links > line.wardley-link');
  const labels = ownElements<SVGTextElement>(svg, 'g.wardley-links > text.wardley-link-label');
  const byOrder = written !== null && written.links.length === lines.length;
  const cores: (Box | null)[] = drawn.map((d) => d.coreBox);
  const edges: DiagramEdge[] = [];
  const links: Link[] = [];
  const linkOf = new Map<number, Link>();
  let unmatched = 0;
  const ends = lines.map((line) => endsOf(svg, line));
  const indexOf = new Map<string, number>();
  written?.nodes.forEach((n, i) => { if (!indexOf.has(n.id)) indexOf.set(n.id, i); });
  lines.forEach((line, k) => {
    const [start, end] = ends[k] as [Point | null, Point | null];
    // A link from a node to itself is drawn with no coordinates.
    if (!start || !end || ![...start, ...end].every(Number.isFinite)) {
      unmatched++;
      return;
    }
    let from: number;
    let to: number;
    if (byOrder) {
      const l = (written as WardleyWritten).links[k] as { from: string; to: string };
      from = indexOf.get(l.from) ?? -1;
      to = indexOf.get(l.to) ?? -1;
    } else {
      const a = nearest(cores, start);
      const b = nearest(cores, end);
      if (Math.max(a.distance, b.distance) > 12) {
        unmatched++;
        return;
      }
      from = a.index;
      to = b.index;
    }
    if (from < 0 || to < 0 || from === to) {
      unmatched++;
      return;
    }
    const link: Link = { from: (parts[from] as Part).key, to: (parts[to] as Part).key, with: [line] };
    links.push(link);
    linkOf.set(k, link);
    const points = pointsAlong(svg, line, 16, lines.length);
    edges.push({ from: link.from, to: link.to, get points() { return points(); }, box: box(line), element: line as unknown as SVGPathElement, markerStart: null, markerEnd: null });
  });
  // Labels come in the order of the links drawn that have one; without that order, a label goes
  // with the line whose middle it is next to (Mermaid puts it 8 units to the left of the middle).
  const labelled = byOrder ? (written as WardleyWritten).links.map((l, k) => (l.labelled ? k : -1)).filter((k) => k >= 0) : null;
  if (labelled && labelled.length === labels.length) {
    labels.forEach((label, i) => linkOf.get(labelled[i] as number)?.with.push(label));
  } else {
    // Each line's ends are read once. A label goes with the first of the closest places closer than
    // 20 units, so only the places in the 20-unit squares around it count, and of the links with
    // the same place only the first.
    const cell = (v: number) => Math.floor(v / 20);
    const squares = new Map<string, { at: Point; link: Link; order: number }[]>();
    const seen = new Set<string>();
    let order = 0;
    for (const [k, link] of linkOf) {
      const [a, b] = ends[k] as [Point | null, Point | null];
      if (!a || !b) continue;
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!(d > 0)) continue;
      const at: Point = [(a[0] + b[0]) / 2 + ((b[1] - a[1]) / d) * 8, (a[1] + b[1]) / 2 - ((b[0] - a[0]) / d) * 8];
      if (seen.has(`${at[0]},${at[1]}`)) continue;
      seen.add(`${at[0]},${at[1]}`);
      const square = `${cell(at[0])},${cell(at[1])}`;
      const list = squares.get(square) ?? [];
      if (list.length === 0) squares.set(square, list);
      list.push({ at, link, order: order++ });
    }
    for (const label of labels) {
      const c = centre(box(label));
      let best: { link: Link; order: number } | null = null;
      let bestD = 20;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (const place of squares.get(`${cell(c[0]) + dx},${cell(c[1]) + dy}`) ?? []) {
            const dist = Math.hypot(place.at[0] - c[0], place.at[1] - c[1]);
            if (dist < bestD || (best && dist === bestD && place.order < best.order)) {
              bestD = dist;
              best = place;
            }
          }
        }
      }
      best?.link.with.push(label);
    }
  }
  // The anchors as drawn, then the components by number.
  const ordered = [...parts.filter((p) => p.number === null), ...parts.filter((p) => p.number !== null).sort((a, b) => (a.number as number) - (b.number as number))];
  // Items keep off the names of the nodes, which Mermaid writes beside them.
  const names = drawn.map((d) => d.g.querySelector<SVGTextElement>(':scope > text.wardley-node-label')).filter((t): t is SVGTextElement => t !== null).map(box);
  const background = ownElements<SVGRectElement>(svg, 'rect.wardley-background')[0];
  const map = partsMap(ordered, { edges, links, titles: names, ...(background ? { background } : {}), doubt: written ? null : 'the source does not give the components drawn, in the order Mermaid draws them, so their numbers would not be those of the order they are written in' });
  map.unmatched = unmatched;
  return map;
}

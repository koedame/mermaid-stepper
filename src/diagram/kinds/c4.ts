/*
 * Reads a C4 diagram (C4Context, C4Container, C4Component, C4Dynamic and C4Deployment, which
 * Mermaid draws alike). Right under the svg:
 *
 *   element   11.16: g.person-man (every kind of element has this class), with no id: a rect (two
 *             paths for a database or a queue), a <text> "<<type>>", an image for a person, a
 *             <text> with its label, then its technology and description.
 *             11.17 on: a <g> holding g.c4-shape.c4-<type>#<svg>-<alias> (g.node, or g.rough-node
 *             with look: handDrawn): g.label-container (the shape; with a circle for a person's
 *             head) and g.label > g.c4-name, g.c4-type, g.c4-descr.
 *   boundary  a <g> with a rect, then <text>s (its label and type): a boundary or a deployment
 *             node. No id.
 *   relation  a <g> with, for each relation, a line (the first) or a path (the others), then the
 *             <text>s of its label and technology. C4Dynamic writes "<n>: " before each label.
 *
 * Mermaid draws, from the top: the elements of a boundary in the order written, then each
 * boundary in it the same way, then the boundary itself; and two relations between the same two
 * parts in the same direction as one (the later label, where the first was written). An alias
 * written again keeps its place among the others and takes the label and the boundary of the last
 * line that writes it; a boundary opens at "{", on its own line or on the next. The source
 * is read to know the alias and the boundary of each element and boundary in that order, and the
 * ends of each relation; when it does not give what is drawn (the same labels, and in 11.17 on
 * the same aliases, in the same order, and as many relations), the drawing is not read.
 *
 * `#n` counts the relations, in the order written. Elements and boundaries are named by their
 * aliases or texts. An element is drawn only while its boundary is; a relation, while both its
 * ends are. Items follow the relations.
 */

import { afterSvgId, boxer, distanceToBox, drawnText, endsOf, keyOf, partsMap, pointsAlong, quoted, unasked, union, type DiagramEdge, type DiagramMap, type Part, type Point, type Why } from './common.js';
import { entities, outlineOf, sourceLines } from './drawn.js';

const ELEMENT = /^(Person|System|SystemDb|SystemQueue|Container|ContainerDb|ContainerQueue|Component|ComponentDb|ComponentQueue)(_Ext)?$/;
const BOUNDARY = /^(Boundary|Enterprise_Boundary|System_Boundary|Container_Boundary|Deployment_Node|Node|Node_L|Node_R)$/;
const RELATION = /^(Rel|BiRel|Rel_Up|Rel_U|Rel_Down|Rel_D|Rel_Left|Rel_L|Rel_Right|Rel_R|Rel_Back|RelIndex)$/;
/**
 * A statement of a line, `Name(arguments)` and maybe `{`, or `null`. The line is read once: the
 * arguments end at its last ")", after which only a "{" may be written.
 */
function statement(line: string): { name: string; args: string; opens: boolean } | null {
  const t = line.trim();
  const name = /^[A-Za-z_]\w*/.exec(t)?.[0];
  if (name === undefined) return null;
  const open = t.slice(name.length).search(/\S/) + name.length;
  if (t[open] !== '(') return null;
  const close = t.lastIndexOf(')');
  if (close < open) return null;
  const after = t.slice(close + 1).trim();
  if (after !== '' && after !== '{') return null;
  return { name, args: t.slice(open + 1, close), opens: after === '{' };
}

/** What a C4 source writes: its elements and boundaries in the order Mermaid draws them, and its relations as Mermaid draws them. */
export interface C4Written {
  things: Written[];
  relations: [string, string][];
}

interface Written {
  alias: string;
  label: string;
  boundary: boolean;
  /** The alias of the boundary it is written in, or "" at the top. */
  parent: string;
  /** Its place in the order the source first writes each alias. */
  index: number;
}

/** The arguments of a call, split at the commas outside quotes, and unquoted. */
function args(text: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    else if (ch === ',' && !quoted) {
      out.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  out.push(cur.trim());
  return out.map((a) => (a.length >= 2 && a.startsWith('"') && a.endsWith('"') ? a.slice(1, -1) : a));
}

/**
 * What a C4 source writes: its elements and boundaries in the order Mermaid draws them, and its
 * relations as Mermaid draws them (one for each two parts in each direction), or `null`.
 */
export function c4Written(source: string): C4Written | null {
  const lines = sourceLines(source, /^C4(Context|Container|Component|Dynamic|Deployment)$/);
  if (!lines) return null;
  const things = new Map<string, Written>();
  const relations: [string, string][] = [];
  const related = new Set<string>();
  const stack = [''];
  /** The boundary written last, while the "{" that opens it may still come on the next line. */
  let pending: string | null = null;
  // Inside `accDescr { … }`, which ends at the first "}" (on any line), as Mermaid reads it.
  let described = false;
  for (const { text } of lines) {
    let t = text.trim();
    if (described) {
      const close = t.indexOf('}');
      if (close < 0) continue;
      described = false;
      t = t.slice(close + 1).trim();
    }
    // The title and description of the diagram for assistive technology, which Mermaid reads to the end of the line or the block.
    if (/^acc(?:Title|Descr)\s*:/.test(t)) continue;
    const block = /^accDescr\s*\{/.exec(t);
    if (block) {
      const close = t.indexOf('}', block[0].length);
      if (close < 0) {
        described = true;
        continue;
      }
      t = t.slice(close + 1).trim();
    }
    if (t === '') continue;
    if (t === '{' && pending !== null) {
      stack.push(pending);
      pending = null;
      continue;
    }
    pending = null;
    if (t === '}') {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const m = statement(t);
    if (!m) continue;
    const { name } = m;
    const a = args(m.args);
    if (ELEMENT.test(name) || BOUNDARY.test(name)) {
      const alias = a[0] ?? '';
      const parent = stack[stack.length - 1] as string;
      const old = things.get(alias);
      // Written again, it keeps its place and takes the label and the boundary of this line, as in Mermaid.
      if (old) {
        old.label = a[1] ?? '';
        old.parent = parent;
      } else things.set(alias, { alias, label: a[1] ?? '', boundary: BOUNDARY.test(name), parent, index: things.size });
      if (!BOUNDARY.test(name)) continue;
      if (m.opens) stack.push(alias);
      else pending = alias;
    } else if (RELATION.test(name)) {
      const [from, to] = name === 'RelIndex' ? [a[1], a[2]] : [a[0], a[1]];
      if (from !== undefined && to !== undefined && !related.has(`${from}\n${to}`)) {
        related.add(`${from}\n${to}`);
        relations.push([from, to]);
      }
    }
  }
  // The order Mermaid draws them in: at each level, its elements, then each boundary's contents and
  // the boundary. A boundary written at the top with no alias would hold itself: it is left out.
  const within = new Map<string, Written[]>();
  for (const t of things.values()) {
    if (t.boundary && t.alias === t.parent) continue;
    const list = within.get(t.parent);
    if (list) list.push(t);
    else within.set(t.parent, [t]);
  }
  const order: Written[] = [];
  const visit = (parent: string) => {
    const list = within.get(parent) ?? [];
    for (const t of list) if (!t.boundary) order.push(t);
    for (const t of list) {
      if (t.boundary) {
        visit(t.alias);
        order.push(t);
      }
    }
  };
  visit('');
  return { things: order, relations };
}

/**
 * Words compared without white space: Mermaid 11.17 on breaks a long label into words on lines,
 * and every version draws a `<br>` written in a label as a line break.
 */
const squash = (s: string): string => s.replace(/<br\s*\/?>/gi, '').replace(/\s+/g, '');

/**
 * True when a label of the source is the text drawn: as written, or with the characters it writes
 * by their codes (`&amp;`, `#35;`), which Mermaid 11.17 on draws as the characters; or, in Mermaid
 * 11.16, which draws each line of a label as a text of its own, its first line.
 */
function drawnAs(label: string, text: string): boolean {
  const drawn = squash(text);
  return squash(label) === drawn || squash(entities(label, true)) === drawn || squash(label.split(/<br\s*\/?>/i)[0] as string) === drawn;
}

/**
 * The shapes that outline an element: its g.label-container when that is a shape, else each shape
 * in it (a person's body and head); a hand-drawn shape, by its border only.
 */
function shapesOf(container: Element | null): SVGGraphicsElement[] {
  if (!(container instanceof SVGGraphicsElement)) return [];
  if (container.localName !== 'g') return [container];
  const kids = Array.from(container.children).filter((c): c is SVGGraphicsElement => c instanceof SVGGraphicsElement);
  if (kids.length > 0 && kids.every((c) => c.localName === 'path')) return outlineOf(container);
  return kids.filter((c) => ['rect', 'path', 'circle', 'ellipse', 'g'].includes(c.localName)).flatMap((c) => outlineOf(c));
}

export function readC4(svg: SVGSVGElement, read: C4Written | null, why: Why = unasked): DiagramMap | null {
  const box = boxer(svg);
  type Drawn = { g: SVGGElement; boundary: boolean; text: string; alias: string | null; outline: SVGGraphicsElement[] };
  const drawn: Drawn[] = [];
  const relationGroups: SVGGElement[] = [];
  for (const g of Array.from(svg.children)) {
    if (!(g instanceof SVGGElement)) continue;
    const kids = Array.from(g.children);
    if (g.classList.contains('person-man')) {
      const name = kids.find((k) => k.localName === 'text' && !/^<<.*>>$/.test(drawnText(k)));
      drawn.push({ g, boundary: false, text: drawnText(name), alias: null, outline: kids.filter((k): k is SVGGraphicsElement => k.localName === 'rect' || k.localName === 'path') });
    } else if (kids.length > 0 && kids.every((k) => k.localName === 'g' && k.classList.contains('c4-shape'))) {
      for (const k of kids as SVGGElement[]) {
        drawn.push({ g: k, boundary: false, text: drawnText(k.querySelector('g.c4-name')), alias: afterSvgId(svg, k.id), outline: shapesOf(k.querySelector(':scope > .label-container')) });
      }
    } else if (kids[0]?.localName === 'rect' && kids.length > 1 && kids.slice(1).every((k) => k.localName === 'text' || k.localName === 'image')) {
      drawn.push({ g, boundary: true, text: drawnText(kids.find((k) => k.localName === 'text')), alias: null, outline: [kids[0] as SVGGraphicsElement] });
    } else if (kids.some((k) => k.localName === 'line' || k.localName === 'path') && kids.every((k) => ['line', 'path', 'text'].includes(k.localName))) {
      relationGroups.push(g);
    }
  }
  if (!drawn.some((d) => !d.boundary)) return null;

  // The source must give what is drawn, in the order drawn.
  if (!read) return null;
  if (read.things.length !== drawn.length) return why(`the source is read as ${read.things.length} ${read.things.length === 1 ? 'element or boundary' : 'elements and boundaries'} (an alias written again is one), and Mermaid drew ${drawn.length}`);
  const kind = (boundary: boolean) => (boundary ? 'boundary' : 'element');
  for (const [i, t] of read.things.entries()) {
    const d = drawn[i] as Drawn;
    if (t.boundary === d.boundary && drawnAs(t.label, d.text) && (d.alias === null || d.alias === t.alias)) continue;
    return why(`Mermaid drew the ${kind(d.boundary)} ${d.alias === null ? quoted(d.text) : `${quoted(d.alias)} (${quoted(d.text)})`} where the source, read in the order Mermaid draws, has the ${kind(t.boundary)} ${quoted(t.alias)} (${quoted(t.label)})`);
  }

  // Elements and boundaries in the order written.
  const counts = { element: 0, boundary: 0 };
  const order = drawn.map((d, i) => ({ d, t: read.things[i] as Written })).sort((a, b) => a.t.index - b.t.index);
  const parts: Part[] = order.map(({ d, t }) => {
    const role = d.boundary ? 'boundary' : 'element';
    return {
      key: keyOf(role, ++counts[role]), role, id: t.alias, text: d.text || null, number: null,
      place: !d.boundary, element: d.g, box: box(d.g), outline: d.outline, with: [d.g], within: [],
    };
  });
  const byAlias = new Map(parts.map((p) => [p.id as string, p]));
  order.forEach(({ t }, i) => {
    const parent = t.parent === '' ? undefined : byAlias.get(t.parent);
    if (parent) (parts[i] as Part).within = [parent.key];
  });

  // Relations: each line or path, with the texts after it (its label, its technology).
  const lines: { line: SVGGeometryElement; texts: SVGTextElement[] }[] = [];
  for (const g of relationGroups) {
    for (const k of Array.from(g.children)) {
      if (k instanceof SVGLineElement || k instanceof SVGPathElement) lines.push({ line: k, texts: [] });
      else if (k instanceof SVGTextElement && lines.length > 0) (lines[lines.length - 1] as { texts: SVGTextElement[] }).texts.push(k);
    }
  }
  if (lines.length !== read.relations.length) return why(`the source writes ${read.relations.length} relations between different pairs of parts, and Mermaid drew ${lines.length}`);
  const relations: Part[] = [];
  const edges: DiagramEdge[] = [];
  for (const [k, { line, texts }] of lines.entries()) {
    const [fromAlias, toAlias] = read.relations[k] as [string, string];
    const from = byAlias.get(fromAlias);
    const to = byAlias.get(toAlias);
    if (!from || !to) return why(`a relation of the source ends at ${quoted(from ? toAlias : fromAlias)}, which is not an element or a boundary Mermaid drew`);
    const key = keyOf('relation', k + 1);
    relations.push({
      key, role: 'relation', id: null, text: drawnText(texts[0]) || null, number: k + 1, place: false,
      element: line, box: union([line, ...texts].map(box)), outline: [line], with: [line, ...texts], within: from === to ? [from.key] : [from.key, to.key],
    });
    if (from === to || !from.place || !to.place) continue;
    // Mermaid draws a relation from the part it starts at; read it the other way if a version does not.
    const [start] = endsOf(svg, line);
    const reverse = start !== null && distanceToBox(to.box, start) < distanceToBox(from.box, start);
    const points = pointsAlong(svg, line, 24, lines.length);
    let along: Point[] | null = null;
    edges.push({
      from: from.key, to: to.key, box: box(line), element: line as unknown as SVGPathElement, markerStart: null, markerEnd: null,
      get points() {
        along ??= reverse ? points().slice().reverse() : points();
        return along;
      },
    });
  }
  return partsMap([...parts, ...relations], { edges, containers: new Set(['boundary']) });
}

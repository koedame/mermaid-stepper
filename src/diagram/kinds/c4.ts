/*
 * Reads a C4 diagram (C4Context, C4Container, C4Component, C4Dynamic and C4Deployment, which
 * Mermaid draws alike). In Mermaid 13 the svg holds g.c4-boundaries > g.c4-boundary[data-id=<alias>],
 * g.c4-elements > g.c4-shape[data-id=<alias>] and g.c4-relations > g.c4-relation[data-id="<from>-><to>"]
 * (its path.c4-rel, its marker and its g.edgeLabel), which are matched with the source by alias. Before it, right under the svg:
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
 * An argument may be named (`$label="Bank"`, `$descr="…"`, `$sprite="…"`), as Mermaid reads it: in
 * the place of the alias or the label it is no text (the element is drawn with no name, in 11.17
 * on), and after them it sets what its name says, `$label` the label of the element, in whatever
 * place it is written.
 *
 * `#n` counts the relations, in the order written. Elements and boundaries are named by their
 * aliases or texts. An element is drawn only while its boundary is; a relation, while both its
 * ends are. Items follow the relations.
 */

import { afterSvgId, boxer, distanceToBox, drawnText, endsOf, keyOf, ownElements, partsMap, pointsAlong, quoted, unasked, union, type DiagramEdge, type DiagramMap, type Part, type Point, type Why } from './common.js';
import { outlineOf, sourceLines } from './drawn.js';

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
  /** Why the source cannot be matched with a drawing (an alias that is a named argument), or `null`. */
  doubt: string | null;
}

interface Written {
  alias: string;
  label: string;
  /** The label another Mermaid version draws for it, where they differ, or `null`. */
  alternative: string | null;
  boundary: boolean;
  /** The alias of the boundary it is written in, or "" at the top. */
  parent: string;
  /** Its place in the order the source first writes each alias. */
  index: number;
}

/** An argument of a call: its text, and its name when it is written as `$name="text"`. */
interface Arg {
  value: string;
  name: string | null;
}

/** The arguments of a call, split at the commas outside quotes, unquoted, and named where written as `$name="text"`. */
function args(text: string): Arg[] {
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
  return out.map((a): Arg => {
    const named = /^\$([^=]*)=\s*"([^"]+)"$/.exec(a);
    if (named) return { name: (named[1] as string).trim(), value: (named[2] as string).trim() };
    return { name: null, value: a.length >= 2 && a.startsWith('"') && a.endsWith('"') ? a.slice(1, -1) : a };
  });
}

/** The places of the arguments of an element or a boundary that hold a text of its own (a description, a technology, a type), as Mermaid reads them. */
function textPlaces(name: string): number[] {
  if (name === 'Container_Boundary') return [];
  if (BOUNDARY.test(name)) return /^(Node|Deployment_Node)/.test(name) ? [2, 3] : [2];
  return /^(Container|Component)/.test(name) ? [2, 3] : [2];
}

/**
 * The alias and the label an element or a boundary takes from its arguments, as Mermaid does: the
 * label is the second argument; written as a named one, it is no text (nothing is drawn for it, in
 * Mermaid 11.17 on); a named `$label` after it sets the label, as text where the place is one of a
 * description, a technology or a type, and elsewhere in Mermaid 12 as text and in 11.17 as no
 * text (`alternative`). `null` when the alias is a named argument or is set by one (no alias then).
 */
function bound(name: string, a: Arg[]): { alias: string; label: string; alternative: string | null } | null {
  if (a[0] !== undefined && a[0].name !== null) return null;
  const places = textPlaces(name);
  let label = a[1] === undefined || a[1].name !== null ? '' : a[1].value;
  let alternative: string | null = null;
  for (const [i, arg] of a.entries()) {
    if (i < 2 || arg.name === null) continue;
    if (arg.name === 'alias') return null;
    if (arg.name !== 'label') continue;
    label = arg.value;
    alternative = places.includes(i) ? null : '';
  }
  return { alias: a[0]?.value ?? '', label, alternative };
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
  let doubt: string | null = null;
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
      const got = bound(name, a);
      if (!got) {
        doubt ??= `${name} has its alias written as a named argument ($alias=…), which is not read as an alias`;
        continue;
      }
      const { alias, label, alternative } = got;
      const parent = stack[stack.length - 1] as string;
      const old = things.get(alias);
      // Written again, it keeps its place and takes the label and the boundary of this line, as in Mermaid.
      if (old) {
        old.label = label;
        old.alternative = alternative;
        old.parent = parent;
      } else things.set(alias, { alias, label, alternative, boundary: BOUNDARY.test(name), parent, index: things.size });
      if (!BOUNDARY.test(name)) continue;
      if (m.opens) stack.push(alias);
      else pending = alias;
    } else if (RELATION.test(name)) {
      const [fromArg, toArg] = name === 'RelIndex' ? [a[1], a[2]] : [a[0], a[1]];
      if (fromArg !== undefined && toArg !== undefined && fromArg.name === null && toArg.name === null) {
        const [from, to] = [fromArg.value, toArg.value];
        if (!related.has(`${from}\n${to}`)) {
          related.add(`${from}\n${to}`);
          relations.push([from, to]);
        }
      } else if (fromArg !== undefined && toArg !== undefined) doubt ??= `${name} has an end written as a named argument, which is not read as an alias`;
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
  return { things: order, relations, doubt };
}

/**
 * Words compared without white space: Mermaid 11.17 on breaks a long label into words on lines,
 * and every version draws a `<br>` written in a label as a line break.
 */
const squash = (s: string): string => s.replace(/<br\s*\/?>/gi, '').replace(/\s+/g, '');

/** What a name written as `#name;` is drawn as in Mermaid 11.16, which draws the character it names; the names it knows by heart. */
const KNOWN = new Map([['amp', '&'], ['lt', '<'], ['gt', '>'], ['quot', '"'], ['apos', "'"], ['nbsp', '']]);

/**
 * Where a drawn text can go on after `at`, when `piece` is written in a label: each place a text
 * that is the label so far ends. A character written by its code or its name (`#35;`, `#copy;`) is
 * drawn as the character in Mermaid 11.16, and from 11.17 on as the text of a reference
 * (`&#35;`, `&copy;`), except `#amp;`, `#lt;` and `#gt;`, which are the characters; so are the
 * `&amp;`, `&lt;` and `&gt;` written as they are, from 11.17 on. A name Mermaid 11.16 draws as a
 * character is any (one or two characters): HTML's table of names is too long to keep here.
 */
function after(drawn: string, at: number, token: string): number[] {
  const forms: string[] = [];
  let anyOf = 0;
  const written = /^#(\w+);$/.exec(token);
  if (written === null) {
    // `&amp;` and its like, written as they are: the text, or from 11.17 on the character.
    forms.push(token, KNOWN.get(token.slice(1, -1)) as string);
  } else {
    const name = written[1] as string;
    if (/^\d+$/.test(name)) {
      const n = Number(name);
      forms.push(`&#${name};`, n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '\ufffd');
      // The codes 128 to 159 are the characters of another table in HTML.
      if (n >= 0x80 && n <= 0x9f) anyOf = 1;
    } else {
      // Drawn as the characters in every version; the other names, as the text of a reference from 11.17 on.
      if (name !== 'amp' && name !== 'lt' && name !== 'gt') forms.push(`&${name};`);
      const known = KNOWN.get(name);
      if (known === undefined) anyOf = 2;
      else forms.push(known);
    }
  }
  const out: number[] = [];
  for (const f of forms) if (drawn.startsWith(f, at)) out.push(at + f.length);
  // Any characters (up to `anyOf` of them): that of a name HTML knows.
  for (let k = 0, to = at; k < anyOf && to < drawn.length; k++) {
    to += (drawn.codePointAt(to) as number) > 0xffff ? 2 : 1;
    out.push(to);
  }
  return out;
}

/** True when `label` can be drawn as `text` (without white space and line breaks, as `squash` leaves it), in any of the Mermaid versions. */
function drawnWith(label: string, text: string): boolean {
  let places = new Set([0]);
  for (const [i, piece] of label.split(/(#\w+;|&(?:amp|lt|gt);)/).entries()) {
    const next = new Set<number>();
    if (i % 2 === 0) {
      const plain = squash(piece);
      for (const at of places) if (text.startsWith(plain, at)) next.add(at + plain.length);
    } else {
      for (const at of places) for (const to of after(text, at, piece)) next.add(to);
    }
    if (next.size === 0) return false;
    places = next;
  }
  return places.has(text.length);
}

/**
 * True when a label of the source is the text drawn, as it is written or with the characters it
 * writes by their codes or names (`&amp;`, `#35;`, `#copy;`) as the Mermaid versions draw them; or,
 * in Mermaid 11.16, which draws each line of a label as a text of its own, its first line.
 */
export function drawnAs(label: string, text: string): boolean {
  const drawn = squash(text);
  return drawnWith(label, drawn) || drawnWith(label.split(/<br\s*\/?>/i)[0] as string, drawn);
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
  const groupOf = new Map<SVGGeometryElement, SVGGElement>();
  const named = ownElements<SVGGElement>(svg, 'g.c4-boundaries > g.c4-boundary[data-id]').length + ownElements<SVGGElement>(svg, 'g.c4-elements > g.c4-shape[data-id]').length > 0;
  for (const g of named ? [] : Array.from(svg.children)) {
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
  if (named) {
    for (const g of ownElements<SVGGElement>(svg, 'g.c4-boundaries > g.c4-boundary[data-id]')) {
      const rect = g.querySelector<SVGGraphicsElement>(':scope > rect');
      drawn.push({ g, boundary: true, text: drawnText(g.querySelector(':scope > text.c4-boundary-label')), alias: g.getAttribute('data-id'), outline: rect ? [rect] : [] });
    }
    for (const g of ownElements<SVGGElement>(svg, 'g.c4-elements > g.c4-shape[data-id]')) {
      const shapes = Array.from(g.children).filter((k): k is SVGGraphicsElement => ['rect', 'path', 'circle', 'ellipse'].includes(k.localName));
      drawn.push({ g, boundary: false, text: drawnText(g.querySelector('text.c4-name')), alias: g.getAttribute('data-id'), outline: shapes });
    }
  }
  if (!drawn.some((d) => !d.boundary)) return null;

  // The source must give what is drawn, in the order drawn (in Mermaid 13, by alias).
  if (!read) return null;
  if (read.doubt !== null) return why(read.doubt);
  const written = new Map(read.things.map((t) => [t.alias, t]));
  if (named) {
    if (read.things.length !== drawn.length) return why(`the source is read as ${read.things.length} ${read.things.length === 1 ? 'element or boundary' : 'elements and boundaries'} (an alias written again is one), and Mermaid drew ${drawn.length}`);
    for (const d of drawn) {
      const t = written.get(d.alias ?? '');
      if (!t || t.boundary !== d.boundary || !(drawnAs(t.label, d.text) || (t.alternative !== null && drawnAs(t.alternative, d.text)))) return why(`Mermaid drew ${quoted(d.alias ?? '')} (${quoted(d.text)}), which the source does not write so`);
    }
  } else if (read.things.length !== drawn.length) return why(`the source is read as ${read.things.length} ${read.things.length === 1 ? 'element or boundary' : 'elements and boundaries'} (an alias written again is one), and Mermaid drew ${drawn.length}`);
  const kind = (boundary: boolean) => (boundary ? 'boundary' : 'element');
  for (const [i, t] of (named ? [] : read.things).entries()) {
    const d = drawn[i] as Drawn;
    if (t.boundary === d.boundary && (drawnAs(t.label, d.text) || (t.alternative !== null && drawnAs(t.alternative, d.text))) && (d.alias === null || d.alias === t.alias)) continue;
    return why(`Mermaid drew the ${kind(d.boundary)} ${d.alias === null ? quoted(d.text) : `${quoted(d.alias)} (${quoted(d.text)})`} where the source, read in the order Mermaid draws, has the ${kind(t.boundary)} ${quoted(t.alias)} (${quoted(t.label)})`);
  }

  // Elements and boundaries in the order written.
  const counts = { element: 0, boundary: 0 };
  const order = drawn.map((d, i) => ({ d, t: (named ? written.get(d.alias ?? '') : read.things[i]) as Written })).sort((a, b) => a.t.index - b.t.index);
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
  if (named) {
    const byEnds = new Map<string, SVGGElement>();
    for (const g of ownElements<SVGGElement>(svg, 'g.c4-relations > g.c4-relation[data-id]')) byEnds.set(g.getAttribute('data-id') ?? '', g);
    for (const [from, to] of read.relations) {
      const g = byEnds.get(`${from}->${to}`);
      const line = g?.querySelector<SVGGeometryElement>(':scope > path.c4-rel');
      if (!g || !line) continue;
      groupOf.set(line, g);
      lines.push({ line, texts: Array.from(g.querySelectorAll<SVGTextElement>(':scope > g.edgeLabel text')) });
    }
  }
  for (const g of named ? [] : relationGroups) {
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
    const group = groupOf.get(line);
    const label = group ? texts[0]?.querySelector('tspan') ?? texts[0] : texts[0];
    relations.push({
      key, role: 'relation', id: null, text: drawnText(label) || null, number: k + 1, place: false,
      element: line, box: union([line, ...texts].map(box)), outline: [line], with: group ? [group] : [line, ...texts], within: from === to ? [from.key] : [from.key, to.key],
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
  return partsMap([...parts, ...relations], { edges, containers: new Set(['boundary']), onPage: true });
}
